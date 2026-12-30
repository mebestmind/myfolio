from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

from .database import init_db
from .seed import seed_if_empty
from .routers import assets, strategy, market, notes, ocr, user_store, auth


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    seed_if_empty()
    yield


app = FastAPI(title="마이폴리오 (MyFolio) API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(assets.router)
app.include_router(strategy.router)
app.include_router(market.router)
app.include_router(notes.router)
app.include_router(ocr.router)
app.include_router(user_store.router)
app.include_router(auth.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
