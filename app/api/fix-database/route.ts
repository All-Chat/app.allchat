/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Message from "@/models/Message";
import User from "@/models/User";
import mongoose from "mongoose";

export async function GET() {
  try {
    await connectDB();
    
    // 1. Fetch all users and their WhatsApp numbers
    const users = await User.find({}).select("whatsappNumbers").lean();
    let totalUpdated = 0;

    // 2. Loop through each user
    for (const user of users) {
      if (user.whatsappNumbers && user.whatsappNumbers.length > 0) {
        
        // Find the active number, or just use the first one they added
        const activeNum = user.whatsappNumbers.find((n: any) => n.isActive) || user.whatsappNumbers[0];
        
        if (activeNum && activeNum.whatsappPhoneNumberId) {
          // 3. Update all messages for this user that are missing the tag
          const result = await Message.updateMany(
            { 
              userId: new mongoose.Types.ObjectId(user._id),
              whatsappPhoneNumberId: { $exists: false } // Only update if it was deleted
            },
            { 
              $set: { whatsappPhoneNumberId: activeNum.whatsappPhoneNumberId } 
            }
          );
          
          totalUpdated += result.modifiedCount;
        }
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `Restore complete! Re-assigned tags to ${totalUpdated} messages. You can go back to your Live Chat now.` 
    });
  } catch (error: any) {
    return NextResponse.json({ 
      success: false, 
      error: error.message 
    }, { status: 500 });
  }
}