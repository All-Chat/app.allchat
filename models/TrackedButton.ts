import mongoose from "mongoose";

/** A template URL button that counts clicks: /r/<code>/<person> sends people on to `target`. */
const TrackedButtonSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    wabaId: { type: String, required: true },
    templateName: { type: String, required: true },
    language: { type: String, required: true },
    index: { type: Number, required: true }, // position of the button in the template
    /** Carousel: the card the button is on, from 0 */
    card: { type: Number, default: null },
    /** "code" = a copy-code button: `target` is the offer code, which WhatsApp wants with every message */
    kind: { type: String, default: "link" },
    label: { type: String, default: "" },
    target: { type: String, required: true },
    /** Only the template's current buttons are active. Old codes keep redirecting. */
    active: { type: Boolean, default: false },
  },
  { timestamps: true },
);
TrackedButtonSchema.index({ wabaId: 1, templateName: 1, language: 1, active: 1 });

// A dev server can hold the model from before `card` existed, and would drop it without a word
if (mongoose.models.TrackedButton && !mongoose.models.TrackedButton.schema.path("card")) mongoose.deleteModel("TrackedButton");

export default mongoose.models.TrackedButton || mongoose.model("TrackedButton", TrackedButtonSchema);
