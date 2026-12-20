
import mongoose from "mongoose";

const CategorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    tenantId: {
      type: String,
      default: null,
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    // Web-friendly name, unique per user (the database has a unique userId+slug index).
    // Filled in automatically from the name; see the pre("validate") hook below.
    slug: {
      type: String,
      trim: true,
    },

    // Optional: categories created automatically by "Sync with Meta" have no image
    image: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

CategorySchema.index({ userId: 1, name: 1 });

function slugify(name: string) {
  return (
    String(name || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "category"
  );
}

// Give every category a slug that no other category of the same user has,
// otherwise the unique index rejects it ("E11000 duplicate key ... slug: null").
// eslint-disable-next-line @typescript-eslint/no-explicit-any
CategorySchema.pre("validate", async function (this: any) {
  if (this.slug && !this.isModified("slug") && !this.isNew) return;
  const base = slugify(this.slug || this.name);
  const Model = this.constructor as mongoose.Model<unknown>;
  // Older categories store userId as text, newer ones as ObjectId: check both.
  const uid = String(this.userId);
  const owners: unknown[] = [uid];
  if (mongoose.isValidObjectId(uid)) owners.push(new mongoose.Types.ObjectId(uid));
  let slug = base;
  // Raw collection query: Mongoose would cast the text userId to ObjectId and miss it.
  const taken = (slug: string) =>
    Model.collection.findOne({ userId: { $in: owners }, slug, _id: { $ne: this._id } }, { projection: { _id: 1 } });
  for (let n = 2; await taken(slug); n++) {
    slug = `${base}-${n}`;
  }
  this.slug = slug;
});

// Rebuild a cached model from before these changes (dev hot reload)
if (mongoose.models.Category && !mongoose.models.Category.schema.path("slug")) {
  mongoose.deleteModel("Category");
}

export default mongoose.models.Category ||
  mongoose.model("Category", CategorySchema);
