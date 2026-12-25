import mongoose from "mongoose";

/** Running numbers of an account, e.g. ticket 12: _id "ticket:<account key>". */
const CounterSchema = new mongoose.Schema({ _id: { type: String }, n: { type: Number, default: 0 } });
const Counter = mongoose.models.Counter || mongoose.model("Counter", CounterSchema);

/** The next number. Two people at the same moment never get the same one. */
export async function nextNumber(name: string): Promise<number> {
  const c = await Counter.findOneAndUpdate({ _id: name }, { $inc: { n: 1 } }, { upsert: true, returnDocument: "after" }).lean<{ n: number }>();
  return c!.n;
}
export default Counter;
