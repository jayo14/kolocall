from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Supabase
    supabase_url: str = ""
    supabase_service_role_key: str = ""

    # Groq
    groq_api_key: str = ""

    # ElevenLabs
    elevenlabs_api_key: str = ""
    elevenlabs_voice_id: str = "21m00Tcm4TlvDq8ikWAM"  # Rachel (default expressive voice)

    # App
    app_env: str = "development"
    port: int = 8000
    host: str = "127.0.0.1"  # set HOST=0.0.0.0 only if you must expose the API directly
    reload: bool = False

    # Security
    api_token: str = ""  # shared merchant token; empty = open dev mode (a warning is logged)
    call_secret: str = ""  # HMAC key for per-call join tokens; random per process if empty
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    max_audio_bytes: int = 2_000_000
    max_turns_per_call: int = 30

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()