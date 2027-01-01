# =========================================================
# 기존 디스코드 봇(discord.py)에 붙여넣을 코드
# 설치: pip install -U discord.py aiohttp google-genai
# 환경변수: API_BASE_URL (예: https://내도메인.vercel.app), BOT_API_SECRET, GEMINI_API_KEY
# 필수: Developer Portal > Bot > Message Content Intent ON
# =========================================================
import json
import os
import re

import aiohttp
import discord
from google import genai
from google.genai import types

API_BASE_URL = os.environ["API_BASE_URL"].rstrip("/")
API_HEADERS = {"Authorization": f"Bearer {os.environ['BOT_API_SECRET']}"}
gemini = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
GEMINI_MODEL = "gemini-2.5-flash"  # 사용 중인 Flash 계열 모델명으로 교체 가능

# 알림이 올라오는 채널만 처리하려면 ID를 넣으세요. 비우면 봇이 볼 수 있는 모든 채널/DM 처리.
ALLOWED_CHANNEL_IDS: set[int] = set()

EXTRACT_SCHEMA = {
    "type": "object",
    "properties": {
        "flow_type": {"type": "string", "enum": ["INCOME", "EXPENSE", "IGNORE"]},
        "amount": {"type": "integer"},
        "memo": {"type": "string"},
        "trans_date": {"type": "string"},
        "account_id": {"type": "string", "nullable": True},
        "category_id": {"type": "string", "nullable": True},
    },
    "required": ["flow_type", "amount", "memo", "trans_date", "account_id", "category_id"],
}


async def api(session: aiohttp.ClientSession, method: str, path: str, **kwargs):
    async with session.request(method, f"{API_BASE_URL}{path}", headers=API_HEADERS, **kwargs) as r:
        return r.status, await r.json()


def extract(text: str, ctx: dict) -> dict:
    prompt = f"""은행/결제 알림 메시지에서 입금 또는 출금을 추출해 JSON으로 답하세요.
오늘 날짜: {ctx['today']}
계좌 목록: {json.dumps(ctx['accounts'], ensure_ascii=False)}
카테고리 목록: {json.dumps(ctx['categories'], ensure_ascii=False)}

규칙:
1. 입금/급여/이자/받음이면 INCOME, 출금/결제/이체보냄이면 EXPENSE. 입출금 알림이 아니거나 금액이 없으면 IGNORE.
2. amount는 원화 정수(양수). IGNORE면 0.
3. trans_date는 YYYY-MM-DD (연도 없으면 오늘 기준 연도).
4. memo는 가맹점/보낸분/받는분 등 핵심 내역을 짧은 한국어로.
5. account_id는 알림의 은행명/계좌 끝자리와 가장 잘 맞는 계좌 id, 모르면 null.
6. category_id는 flow_type이 같은 카테고리 중 가장 적절한 id, 모르면 null.

메시지:
{text}"""
    res = gemini.models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=EXTRACT_SCHEMA,
            temperature=0,
        ),
    )
    return json.loads(res.text)


class CancelView(discord.ui.View):
    def __init__(self, tx_id: str, discord_user_id: str):
        super().__init__(timeout=3600)
        self.tx_id = tx_id
        self.discord_user_id = discord_user_id

    @discord.ui.button(label="취소", style=discord.ButtonStyle.danger, emoji="↩️")
    async def cancel(self, interaction: discord.Interaction, button: discord.ui.Button):
        # 가족 누구든 취소 가능 (연동된 디스코드 계정이면 API가 같은 가계부인지 검증)
        async with aiohttp.ClientSession() as session:
            status, data = await api(
                session, "DELETE", f"/api/discord/transactions/{self.tx_id}",
                params={"discord_user_id": str(interaction.user.id)},
            )
        if status == 200:
            button.disabled = True
            await interaction.response.edit_message(content="↩️ 등록을 취소했습니다.", view=self)
        else:
            await interaction.response.send_message(data.get("error", "취소 실패"), ephemeral=True)


# ---- 기존 클라이언트 객체(client)에 on_message가 이미 있다면 아래 내용을 그 안에 합치세요 ----
@client.event  # noqa: F821  (기존 코드의 client / bot 변수명에 맞게 수정)
async def on_message(message: discord.Message):
    # 사람 계정뿐 아니라 알림 자동화(웹훅)도 받으려면 아래 줄을 조정하세요.
    if message.author.id == client.user.id or not message.content:  # noqa: F821
        return
    if ALLOWED_CHANNEL_IDS and message.channel.id not in ALLOWED_CHANNEL_IDS:
        return

    uid = str(message.author.id)
    text = message.content.strip()

    async with aiohttp.ClientSession() as session:
        # 1) 연동: "연동 A1B2C3D4"
        m = re.match(r"^연동\s+([A-Za-z0-9]{6,12})$", text)
        if m:
            status, data = await api(session, "POST", "/api/discord/link", json={
                "discord_user_id": uid,
                "discord_name": message.author.display_name,
                "code": m.group(1),
            })
            if status == 200:
                await message.reply(f"✅ '{data['household_name']}'에 연동되었습니다. 이제 입출금 알림을 보내면 자동 등록됩니다.")
            else:
                await message.reply(f"❌ {data.get('error', '연동 실패')}")
            return

        # 2) 가계부 계좌/카테고리 조회 (미연동이면 조용히 안내)
        status, ctx = await api(session, "GET", "/api/discord/context", params={"discord_user_id": uid})
        if status == 403:
            await message.reply("먼저 웹 설정에서 연동 코드를 발급해 `연동 코드`를 보내주세요.")
            return
        if status != 200:
            return

        # 3) Gemini 추출 (동기 SDK이므로 스레드로 실행)
        import asyncio
        try:
            result = await asyncio.to_thread(extract, text, ctx)
        except Exception as e:  # 파싱 실패 시 무시
            print("gemini error:", e)
            return
        if result["flow_type"] == "IGNORE" or result["amount"] <= 0:
            return

        # 4) 즉시 등록
        status, data = await api(session, "POST", "/api/discord/transactions", json={
            "discord_user_id": uid,
            "message_id": str(message.id),
            "flow_type": result["flow_type"],
            "amount": result["amount"],
            "memo": result["memo"],
            "trans_date": result["trans_date"],
            "account_id": result["account_id"],
            "category_id": result["category_id"],
        })

    if status != 200:
        await message.reply(f"❌ 등록 실패: {data.get('error', status)}")
        return
    if data.get("duplicate"):
        return

    tx = data["transaction"]
    sign = "+" if tx["flow_type"] == "INCOME" else "-"
    label = "입금" if tx["flow_type"] == "INCOME" else "출금"
    await message.reply(
        f"✅ {label} {sign}{int(tx['amount']):,}원 등록\n"
        f"계좌: {tx['account_name']} · 분류: {tx.get('category_name') or '미분류'}\n내역: {tx['memo'] or '-'}",
        view=CancelView(tx["id"], uid),
    )
