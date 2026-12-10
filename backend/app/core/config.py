from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "postgresql+asyncpg://futbol:changeme@db:5432/futbol"

    # Auth / JWT
    SECRET_KEY: str = "CHANGE_ME_TO_LONG_RANDOM_STRING"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # CORS
    ALLOWED_ORIGINS: str = (
        "http://localhost:5173,http://localhost:3007,https://futbol.buenalynch.com,https://worldcup.buenalynch.com"
    )

    # App
    APP_NAME: str = "futbol"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False

    # File uploads
    UPLOAD_DIR: str = "/app/uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    # football-data.org sync
    FOOTBALL_DATA_API_KEY: str = "CHANGE_ME"
    FOOTBALL_DATA_COMPETITION: str = "WC"
    # Optional season start year (e.g. "2025" = CL 2025/26). Empty = current
    # season — always leave empty in production. Used to load a finished past
    # season for local testing (real two-legged knockouts) or snapshotting.
    FOOTBALL_DATA_SEASON: str = ""
    FETCH_INTERVAL_MINUTES: int = 60
    # Faster cadence while a match is live/in-window (free tier = 10 req/min;
    # each sync is 3 requests, so even 2 min is far within limits).
    LIVE_FETCH_INTERVAL_MINUTES: int = 2

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",")]

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
