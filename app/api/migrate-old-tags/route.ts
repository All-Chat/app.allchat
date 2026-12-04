/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import CampaignReport from "@/models/CampaignReport";
import Workflow from "@/models/Workflow";
import Tag from "@/models/Tag";
import Contact from "@/models/Contact";
import OptNumber from "@/models/OptNumber";

export async function GET() {
  try {
    await connectDB();

    // 1. Fetch all active workflows and map them
    const workflows = await Workflow.find({ active: true }).lean();
    const tags = await Tag.find({}).lean();
    const tagIdToName = new Map<string, string>();
    for (const tag of tags) tagIdToName.set(tag._id.toString(), tag.name);

    // Helper to recursively find tags/opt-outs down the chain
    const getActionsFromStep = (stepId: string, steps: Record<string, any>, depth = 0): { tagIds: string[], optOut: boolean } => {
      if (!stepId || depth > 10) return { tagIds: [], optOut: false };
      const step = steps[stepId];
      if (!step) return { tagIds: [], optOut: false };

      if (step.stepType === "tag_node" && step.selectedTag) {
        return { tagIds: [step.selectedTag], optOut: false };
      }
      if (step.stepType === "opt_in_node") {
        return { tagIds: [], optOut: true };
      }
      
      if (step.nextStepId) {
        return getActionsFromStep(step.nextStepId, steps, depth + 1);
      }
      
      return { tagIds: [], optOut: false };
    };

    // 2. Process CampaignReports in batches to prevent memory crashes
    let updatedCount = 0;
    const chunkSize = 1000;
    let skip = 0;

    while (true) {
      const reports = await CampaignReport.find({ "replies.0": { $exists: true } })
        .skip(skip)
        .limit(chunkSize)
        .select("phone userId replies")
        .lean();

      if (reports.length === 0) break;

      for (const report of reports) {
        const tagsToApply = new Set<string>();
        let shouldOptOut = false;

        for (const reply of report.replies) {
          const lowerReply = String(reply || "").toLowerCase().trim();

          for (const wf of workflows) {
            if (!wf.steps) continue;
            let matchedStepId: string | null = null;

            // A. Check Button Clicks (Exact match)
            for (const id in wf.steps) {
              const step = wf.steps[id];
              if (step.buttons) {
                for (const btn of step.buttons) {
                  if (btn.id === reply || btn.label?.toLowerCase() === lowerReply) {
                    matchedStepId = btn.nextStepId;
                    break;
                  }
                }
              }
              if (matchedStepId) break;
            }

            // B. Check Triggers (Respecting matchMode)
            if (!matchedStepId) {
              for (const trigger of wf.triggers || []) {
                const k = (trigger.keyword || "").trim();
                const m = (trigger.matchMode || "contains").toLowerCase();
                
                let isMatch = false;
                if (m === "exists" || k === "*" || k === "") isMatch = true;
                else if (m === "exact") isMatch = lowerReply === k.toLowerCase();
                else isMatch = lowerReply.includes(k.toLowerCase());

                if (isMatch) {
                  matchedStepId = wf.rootStepId;
                  break;
                }
              }
            }

            // C. If matched, extract actions
            if (matchedStepId) {
              const actions = getActionsFromStep(matchedStepId, wf.steps);
              if (actions.optOut) shouldOptOut = true;
              for (const tagId of actions.tagIds) {
                const tagName = tagIdToName.get(tagId);
                if (tagName) tagsToApply.add(tagName);
              }

              // D. Check triggerActions array (legacy fallback)
              const rootStep = wf.steps[matchedStepId];
              if (rootStep?.triggerActions) {
                for (const action of rootStep.triggerActions) {
                  if (action.type === "opt_in_node") shouldOptOut = true;
                  else if (action.type === "tag_node") {
                    const tagStep = wf.steps[action.stepId];
                    if (tagStep?.selectedTag) {
                      const tagName = tagIdToName.get(tagStep.selectedTag);
                      if (tagName) tagsToApply.add(tagName);
                    }
                  }
                }
              }
            }
          }
        }

        // 3. Apply to DB
        if (tagsToApply.size > 0 || shouldOptOut) {
          if (tagsToApply.size > 0) {
            await Contact.findOneAndUpdate(
              { phone: report.phone, userId: report.userId },
              { $addToSet: { tags: { $each: Array.from(tagsToApply) } } },
              { upsert: true }
            );
          }
          if (shouldOptOut) {
            await OptNumber.findOneAndUpdate(
              { phoneNumber: report.phone, userId: report.userId },
              { $setOnInsert: { phoneNumber: report.phone, userId: report.userId, createdBy: report.userId } },
              { upsert: true }
            );
          }
          updatedCount++;
        }
      }
      
      skip += chunkSize;
    }

    return NextResponse.json({ 
      success: true, 
      message: `✅ Migration complete! Updated tags and opt-outs for ${updatedCount} contacts based on old campaign replies.` 
    });

  } catch (error: any) {
    console.error("❌ Migration Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}