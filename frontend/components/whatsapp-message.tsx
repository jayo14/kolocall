import { Fragment } from "react";

/** Shows the message roughly as WhatsApp will: *stars* become bold. */
export function MessageBubble({ text }: { text: string }) {
  return (
    <div className="rounded-2xl rounded-tl-sm bg-success p-4 text-sm leading-relaxed break-words whitespace-pre-wrap">
      {text.split(/\*([^*\n]+)\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))}
    </div>
  );
}

export function openWhatsApp(phone: string, message: string) {
  // wa.me needs the country code: a local 080… number becomes 23480…
  const digits = phone.replace(/\D/g, "").replace(/^0/, "234");
  window.open(`https://wa.me/${digits}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
}

/** Opens the phone's own SMS app with the text filled in. No SMS API, the merchant taps send. */
export function openSms(phone: string, message: string) {
  const digits = phone.replace(/\D/g, "").replace(/^0/, "234");
  window.location.href = `sms:+${digits}?body=${encodeURIComponent(message)}`;
}

/** The day a reminder becomes due: the day after the promised date. */
export function reminderDay(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
