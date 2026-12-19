from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_name: str = "ESTATIQ AI Python API"
    database_url: str = ""
    frontend_origin: str = "http://localhost:3000"
    session_secret: str = "change-this-secret-before-production"
    session_days: int = 14
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

settings = Settings()
