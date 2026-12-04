/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import mongoose from "mongoose";
import Campaign from "@/models/Campaign";
import User from "@/models/User";

export async function GET() {
  try {
    await connectDB();
    
    const campaigns = await Campaign.find({});
    let updatedCount = 0;

    for (const camp of campaigns) {
      const userId = camp.userId;
      const user = await User.findById(userId);
      
      let payer = user;
      if (user?.parentTenantId) {
        const parent = await User.findOne({ tenantId: user.parentTenantId });
        if (parent) payer = parent;
      }

      const getPriceForCategory = (category: string) => {
        const cat = (category || "MARKETING").toUpperCase().trim();
        if (cat === "MARKETING") return payer?.priceMarketing || 0;
        if (cat === "UTILITY") return payer?.priceUtility || 0;
        if (cat === "AUTHENTICATION") return payer?.priceAuthentication || 0;
        return payer?.pricePerMessage || 0;
      };

      const trueDeliveredCount = 
        Number(camp.stats?.delivered || 0) + 
        Number(camp.stats?.read || 0) + 
        Number(camp.stats?.replied || 0);
      
      const price = getPriceForCategory(camp.templateCategory);
      const amount = Math.round(trueDeliveredCount * price * 100) / 100;

      camp.pricePerMessage = price;
      camp.totalDeducted = amount;
      await camp.save();
      
      updatedCount++;
    }

    return NextResponse.json({ 
      success: true, 
      message: `Successfully updated ${updatedCount} old campaigns with deducted prices.`,
    });
  } catch (error: any) {
    console.error("Backfill Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}