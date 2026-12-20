from app.sms import SMS_MAX, build_sms, gsm_safe


def test_gsm_safe_replaces_naira_emoji_and_accents():
    out = gsm_safe("₦5,000 Café 👋 *bold*")
    assert out == "NGN 5,000 Cafe bold"
    assert out.isascii()


def test_sms_fits_one_segment_even_with_long_names():
    link = "https://kolocall.vercel.app/pay/inv_0123456789ab"
    msg = build_sms("Chinedu Okafor", "The Very Long Business Name & Sons Trading Company Ltd", 1234567.0, "Sat 20 Dec", link)
    assert len(msg) <= SMS_MAX and msg.isascii() and "₦" not in msg
    assert "NGN 1,234,567" in msg and link in msg


def test_sms_keeps_short_business_name():
    msg = build_sms("Kemi", "Aso Hub", 25000, "Mon 01 Jan", "https://x.co/pay/i")
    assert "Aso Hub" in msg and msg.startswith("Hi Kemi,")
