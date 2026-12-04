/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * ═══════════════════════════════════════════════════════════════
 * UPDATE SCRIPT: Mark existing test messages with source: "test"
 * ═══════════════════════════════════════════════════════════════
 * 
 * Run this script ONCE to update existing messages in the database.
 * It marks messages that were sent via the test message route
 * (not campaign messages, not workflow messages).
 * 
 * HOW TO RUN:
 *   node scripts/update-test-messages-source.js
 * 
 * Or with tsx:
 *   npx tsx scripts/update-test-messages-source.js
 * 
 * WHAT IT DOES:
 *   1. Finds all outgoing messages (direction: "out")
 *   2. Excludes campaign messages (text is empty "")
 *   3. Excludes workflow messages (has senderNumber field)
 *   4. Marks the remaining as source: "test"
 * ═══════════════════════════════════════════════════════════════
 */

require('dotenv').config({ path: '.env.local' });

const mongoose = require('mongoose');

// ═══════════════════════════════════════════════════════════════
// MESSAGE SCHEMA (matches your models/Message.ts)
// ═══════════════════════════════════════════════════════════════
const MessageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  phone: String,
  text: { type: String, default: "" },
  direction: { type: String, enum: ["in", "out"] },
  messageType: { type: String, default: "text" },
  mediaUrl: { type: String, default: null },
  contactName: { type: String, default: null },
  profilePicUrl: { type: String, default: null },
  whatsappMessageId: { type: String, default: null },
  metaMessageId: { type: String, default: null },
  status: { type: String, default: "sent" },
  templateName: { type: String, default: null },
  templateHeaderType: { type: String, default: null },
  templateHeaderText: { type: String, default: null },
  templateBodyText: { type: String, default: null },
  templateFooter: { type: String, default: null },
  templateButtons: { type: String, default: null },
  templateLanguage: { type: String, default: null },
  whatsappPhoneNumberId: { type: String, default: null },
  fromPhone: { type: String, default: null },
  senderNumber: { type: String, default: null },
  source: { type: String, default: null },  // ✅ The field we're updating
}, { timestamps: true, strict: false });  // strict: false allows any field

const Message = mongoose.models.Message || mongoose.model("Message", MessageSchema);

// ═══════════════════════════════════════════════════════════════
// MAIN UPDATE FUNCTION
// ═══════════════════════════════════════════════════════════════
async function updateTestMessages() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  UPDATE SCRIPT: Marking existing test messages with source: "test"');
  console.log('═══════════════════════════════════════════════════════════════\n');

  // Connect to MongoDB
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('❌ MONGODB_URI not found in environment variables!');
    console.error('   Make sure .env.local has MONGODB_URI=your_connection_string');
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB\n');

    // ═══════════════════════════════════════════════════════════════
    // STEP 1: Find all outgoing messages that are NOT yet marked
    // ═══════════════════════════════════════════════════════════════

    // Test messages are:
    // - direction: "out" (outgoing)
    // - text is NOT empty (campaign messages have text: "")
    // - senderNumber is null or missing (workflow messages have senderNumber set)
    
    const testMessageQuery = {
      direction: "out",
      source: { $in: [null, ""] },  // Not yet marked
      text: { $ne: "" },            // Exclude campaign messages (empty text)
      $or: [
        { senderNumber: { $exists: false } },
        { senderNumber: null },
        { senderNumber: "" },
      ],
    };

    console.log('🔍 Finding unmarked test messages...');
    console.log('   Criteria: direction=out, text not empty, no senderNumber\n');

    const count = await Message.countDocuments(testMessageQuery);
    console.log(`📊 Found ${count} messages that look like test messages\n`);

    if (count === 0) {
      console.log('✅ No messages need updating. All test messages are already marked!');
      console.log('\n═══════════════════════════════════════════════════════════════\n');
      await mongoose.disconnect();
      return;
    }

    // ═══════════════════════════════════════════════════════════════
    // STEP 2: Show a preview of what will be updated
    // ═══════════════════════════════════════════════════════════════
    const preview = await Message.find(testMessageQuery)
      .select('phone text templateName messageType createdAt status')
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    console.log('📋 Preview (first 10 messages to be updated):');
    console.log('────────────────────────────────────────────────────');
    preview.forEach((msg, i) => {
      console.log(`  ${i + 1}. Phone: +${msg.phone} | Template: ${msg.templateName || 'N/A'} | Status: ${msg.status} | Date: ${new Date(msg.createdAt).toLocaleString()}`);
    });
    console.log('────────────────────────────────────────────────────\n');

    // ═══════════════════════════════════════════════════════════════
    // STEP 3: Ask for confirmation
    // ═══════════════════════════════════════════════════════════════
    console.log(`⚠️  About to mark ${count} messages with source: "test"`);
    console.log('   This will make them show up in the Test Messages Report page.');
    console.log('   Campaign messages and workflow messages will NOT be affected.\n');

    // Auto-confirm if running with --yes flag
    const args = process.argv.slice(2);
    if (!args.includes('--yes')) {
      console.log('   To skip confirmation, run: node scripts/update-test-messages-source.js --yes\n');
      
      // Simple confirmation for non-interactive environments
      console.log('   Proceeding with update in 3 seconds...');
      await new Promise(r => setTimeout(r, 3000));
    }

    // ═══════════════════════════════════════════════════════════════
    // STEP 4: Update all matching messages
    // ═══════════════════════════════════════════════════════════════
    console.log('⏳ Updating messages...\n');

    const result = await Message.updateMany(
      testMessageQuery,
      { $set: { source: "test" } }
    );

    console.log('═══════════════════════════════════════════════════════════════');
    console.log('  ✅ UPDATE COMPLETE!');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`  Matched:   ${result.matchedCount} messages`);
    console.log(`  Modified:  ${result.modifiedCount} messages`);
    console.log(`  Acknowledged: ${result.acknowledged ? 'Yes' : 'No'}`);
    console.log('═══════════════════════════════════════════════════════════════\n');

    // ═══════════════════════════════════════════════════════════════
    // STEP 5: Verify the update
    // ═══════════════════════════════════════════════════════════════
    const testCount = await Message.countDocuments({ source: "test" });
    const campaignCount = await Message.countDocuments({ direction: "out", text: "" });
    const workflowCount = await Message.countDocuments({ direction: "out", senderNumber: { $exists: true, $ne: null, $ne: "" } });

    console.log('📊 Verification:');
    console.log('────────────────────────────────────────────────────');
    console.log(`  Messages with source: "test"  → ${testCount}`);
    console.log(`  Campaign messages (text: "")   → ${campaignCount}`);
    console.log(`  Workflow messages (has sender) → ${workflowCount}`);
    console.log('────────────────────────────────────────────────────');
    console.log('\n✅ Test Messages Report page will now only show test messages!\n');

    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.');
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error.stack);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
}

// Run the script
updateTestMessages();