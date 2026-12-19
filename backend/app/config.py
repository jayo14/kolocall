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

    # Spitch (Nigerian-accented TTS; preferred over ElevenLabs when set)
    spitch_api_key: str = ""
    spitch_voice_english: str = "lucy"
    spitch_voice_pidgin: str = "boma"
    spitch_voice_yoruba: str = "sade"
    spitch_voice_hausa: str = "amina"
    spitch_voice_igbo: str = "ngozi"

    # YarnGPT (Nigerian TTS; used when Spitch is unset or fails)
    yarngpt_api_key: str = ""
    yarngpt_voice: str = ""  # an id from GET https://api.yarngpt.ai/api/v1/voices

    # App
    app_env: str = "development"
    port: int = 8000
    host: str = "127.0.0.1"  # set HOST=0.0.0.0 only if you must expose the API directly
    reload: bool = False

    frontend_url: str = "https://kolocall.vercel.app"  # where payment links in messages point

    # Security
    session_secret: str = ""  # signs login sessions; falls back to a hash of the Supabase key, else random per process
    use_supabase_db: bool = True  # store accounts + invoices in Supabase when it is reachable
    call_secret: str = ""  # HMAC key for per-call join tokens; random per process if empty
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000,https://kolocall.vercel.app"
    max_audio_bytes: int = 2_000_000
    max_turns_per_call: int = 30

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()