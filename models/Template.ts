import mongoose from "mongoose";

const TemplateSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  
  // ==========================================
  // 🔴 MULTI-TENANT DATA ISOLATION
  // ==========================================
  tenantId: { type: String, default: null, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },

  name: { type: String, required: true },
  category: { type: String, default: "MARKETING" },
  language: { type: String, default: "en_US" },
  components: { type: Array, default: [] },
  status: { type: String, default: "pending" },
  metaTemplateId: { type: String },
  // Commerce templates (carousel / catalog / multi-product). See lib/commerce.ts.
  // Holds the product, card and section setup used to fill parameters at send time.
  commerce: { type: Object, default: null },
  /** Name in Meta's template library, when it was made from there */
  library: { type: String, default: "" },
  error: { type: Object },
  /** Legal confirmation the user ticked (who saw what, when, from where) */
  consent: { type: Object, default: null },
}, { timestamps: true });

// A dev server (or long-running worker) can hold a model compiled from an older
// schema. Mongoose then silently drops fields it doesn't know (e.g. `commerce`),
// so recompile when the cached model is missing a path.
if (mongoose.models.Template && !mongoose.models.Template.schema.path("library")) {
  mongoose.deleteModel("Template");
}

export default mongoose.models.Template || mongoose.model("Template", TemplateSchema);
