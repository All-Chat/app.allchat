/* eslint-disable @typescript-eslint/no-explicit-any */
/** Reads one WhatsApp message as Meta sends it: its text, kind and file. */
import { describeOrder } from "@/lib/orders";
import { sharedContactText } from "@/lib/shared-card";

/** Answers that are not a button: a filled-in form, or allowing calls */
function interactiveText(msg: any): string {
  if (msg.interactive?.nfm_reply) return "📋 Form filled in";
  const call = msg.interactive?.call_permission_reply;
  return call ? (call.response === "accept" ? "✅ You may call this customer now" : "❌ The customer does not want calls") : "";
}

export function parseMessage(msg: any) {
  let text = "";
  let messageType = "text";
  let mediaId: string | null = null;

  switch (msg.type) {
    case "text":
      text = msg.text?.body || "";
      break;

    case "button":
      text = msg.button?.text || msg.button?.payload || "";
      break;

    case "interactive":
      text =
        msg.interactive?.button_reply?.title ||
        msg.interactive?.list_reply?.title ||
        interactiveText(msg);
      break;

    case "image":
      text = msg.image?.caption || "";
      messageType = "image";
      mediaId = msg.image?.id;
      break;

    case "video":
      text = msg.video?.caption || "";
      messageType = "video";
      mediaId = msg.video?.id;
      break;

    case "document":
      text = msg.document?.filename || "Document";
      messageType = "document";
      mediaId = msg.document?.id;
      break;

    case "audio":
      messageType = "audio";
      mediaId = msg.audio?.id;
      break;

    case "sticker":
      messageType = "sticker";
      mediaId = msg.sticker?.id;
      break;

    case "location":
      text = `Location: ${msg.location?.latitude ?? ""},${msg.location?.longitude ?? ""}`;
      break;

    case "contacts":
      text = sharedContactText(msg);
      break;

    case "order":
      text = describeOrder(msg.order);
      break;

    default:
      text = `[${msg.type}]`;
      break;
  }

  return { text, messageType, mediaId };
}
