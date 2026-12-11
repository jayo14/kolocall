import pytest
from app.disputes import find_dispute


@pytest.mark.parametrize("said", [
    "I want a refund", "give me my refunds", "this is a scam", "this na scam o", "I go cancel the order",
    "the item was damaged", "it came damaged o", "wrong item abeg", "delivery delayed for two weeks",
    "I never received it", "refunt me my money",  # Whisper-style misspelling
    "cancle am", "scamm", "this is fraud", "I no pay, delivery delayed",
])
def test_detects(said):
    assert find_dispute(said), said


@pytest.mark.parametrize("said", [
    "I fit drop 25,000 today", "money never complete o", "balance on Friday abeg",
    "no wahala I will pay", "I can transfer tomorrow", "the design was lovely",
    "I received the logo, thanks", "that is not a scam, I trust you", "no refund needed, I will pay",
    "I don't want to cancel, I want to pay", "the cancellation..." ,
])
def test_ignores_benign_or_negated(said):
    assert find_dispute(said) is None, said


def test_negation_does_not_hide_a_second_trigger():
    assert find_dispute("no refund, I just want to cancel") == "cancel"


def test_merchant_keywords_are_honoured():
    assert find_dispute("this is harassment", ["harassment"]) == "harassment"
    assert find_dispute("this is harassment") is None
