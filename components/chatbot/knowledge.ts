// AllChat documentation used by the Alex help assistant (components/Chatbot.tsx).
// Loaded lazily, so it never adds to the first page load.
// Section headers are ALL-CAPS lines ending with a colon; each section becomes one searchable chunk.

export const rawDocumentation = `
AllChat is a WhatsApp communication, automation, campaign, and customer management platform designed to help businesses manage their WhatsApp communication from a single dashboard. AllChat allows businesses to connect WhatsApp Business accounts, manage conversations, create and use WhatsApp templates, send individual test messages, run bulk campaigns, create automated workflows, manage tags, collect customer information through forms, view reports, synchronize information with Google Sheets, and manage account billing and balance. AllChat also includes Drip Campaigns (automated message sequences), E-commerce (products, catalogues, WhatsApp Shop and orders), AI Agents that answer customers, Lead Management with an activity calendar, Appointments with reminders and birthday wishes, Team users and a Team Inbox, and an Integrations page.

AllChat is organized into multiple major sections including Overview, Integrations, Messaging, Campaigns, Drip Campaigns, E-commerce, Automation, Contacts, Sheets, Leads, Appointments, Team, Transactions, and Settings. The exact features available to a user can depend on their account configuration and connected WhatsApp Business account.

DASHBOARD:
The AllChat Dashboard provides an overview of the business WhatsApp account and its activity. The dashboard can display information such as connected WhatsApp numbers, WhatsApp number status, account balance, recharge information, messaging activity, campaign activity, and other important account-level information.

The Dashboard is intended to provide a quick overview of the current state of the AllChat account without requiring the user to open each individual section.

WHATSAPP NUMBER CONNECTION:
Businesses can connect their WhatsApp Business Account and WhatsApp phone number to AllChat through the WhatsApp onboarding process.

To connect a WhatsApp Number:
Go to Settings -> WhatsApp Numbers.

AllChat uses Meta's WhatsApp onboarding and Embedded Signup flow to allow businesses to connect their WhatsApp Business Account. During the onboarding process, the business may be required to log in with its Meta account, select or create the appropriate business assets, select a WhatsApp Business Account, select a phone number, and complete the required Meta onboarding steps.

After a WhatsApp number has been successfully connected, it can be used for messaging, templates, test messages, campaigns, and automation depending on the number's status and configuration.

If a WhatsApp number is not visible or cannot be connected, the user should check whether the number is eligible for WhatsApp Business onboarding, whether the correct Meta Business account is being used, and whether the WhatsApp Business Account has been configured correctly.

WHATSAPP NUMBER STATUS:
Connected WhatsApp numbers may have different statuses depending on their configuration and Meta account state.

When troubleshooting a WhatsApp number, check:
1. Whether the number is connected to AllChat.
2. Whether the WhatsApp Business Account is correctly connected.
3. Whether the phone number is active.
4. Whether the number is registered correctly.
5. Whether the number has any restrictions.
6. Whether the correct WhatsApp Business Account is being used.
7. Whether the number is available for sending messages.

If a number is connected but messages cannot be sent, the user should first check the number status, template status, recipient number, account balance, and any error displayed by the system.

MESSAGING:
The Messaging section is used for managing WhatsApp conversations, templates, test messages, and test message reports.

Messaging contains:
- Live Chat
- Create Template
- View Templates
- Send Test Message
- Test Message Report

LIVE CHAT:
Live Chat allows team members to manage incoming WhatsApp conversations and communicate directly with customers.

To use Live Chat:
Go to Messaging -> Live Chat.

Select the required WhatsApp number, search for the customer, open the customer's conversation, review previous messages, and send a reply.

Live Chat is primarily used for handling customer conversations manually. Team members can use it to respond to incoming customers, continue existing conversations, and manage customer communication from the AllChat dashboard.

If a customer conversation cannot be found, check that the correct WhatsApp number is selected and search using the customer's phone number or available customer information.

WHATSAPP TEMPLATES:
WhatsApp templates are pre-approved message formats used for outbound WhatsApp communication. Templates are especially important when businesses need to initiate conversations with customers or send messages outside the applicable customer-service conversation window.

A WhatsApp template can contain:
- Template name
- Category
- Language
- Header
- Body
- Footer
- Buttons
- Variables

The template body contains the main message. Variables allow dynamic information to be inserted into the message, such as customer names, order information, dates, amounts, links, or other supported values.

Templates must follow WhatsApp and Meta's template policies and must be approved before they can be used for applicable outbound messaging.

CREATE TEMPLATE:
To create a WhatsApp template:
Go to Messaging -> Create Templates.

The general process is:
1. Enter a template name.
2. Select the appropriate category.
3. Select the required language.
4. Enter the message body.
5. Add variables if required.
6. Add a header if required.
7. Add a footer if required.
8. Add supported buttons if required.
9. Review the template.
10. Submit the template for approval.

Template names should be meaningful and easy to identify later. Businesses should avoid creating unnecessary duplicate templates.

TEMPLATE VARIABLES:
Variables are placeholders inside a template that are replaced with dynamic values when the message is sent.

For example, a template may contain:
Hello {{1}}, your order {{2}} has been confirmed.

When sending the message, the variables can be replaced with actual values such as:
Hello Rahul, your order ORD123 has been confirmed.

When a template contains variables, the number and order of variables must match the values supplied when sending the message.

If a message fails because of variables, check:
1. Whether all required variables are provided.
2. Whether variables are provided in the correct order.
3. Whether any required variable is empty.
4. Whether the template selected is the correct template.
5. Whether the template structure matches the approved template.

VIEW TEMPLATES:
To view existing templates:
Go to Messaging -> View Templates.

The template list allows users to search for templates, view template names, check template categories, check template status, and preview templates.

A template may have different statuses depending on the Meta approval state and AllChat synchronization state.

Before using a template in a campaign or test message, verify that the template exists, belongs to the correct WhatsApp Business Account, uses the correct language, and is approved and available for use.

If a template is missing:
1. Search using the exact template name.
2. Check the selected WhatsApp number.
3. Check whether the template belongs to the connected WhatsApp Business Account.
4. Check whether the template has been approved.
5. Check whether the template has been synchronized correctly.

SEND TEST MESSAGE:
Send Test Message allows a business to test a WhatsApp template before using it in a larger campaign.

To send a test message:
Go to Messaging -> Send Test Message.

The general process is:
1. Select the WhatsApp number.
2. Enter the recipient phone number.
3. Select an approved template.
4. Enter values for template variables.
5. Review the message.
6. Send the test message.
7. Check the Test Message Report for the result.

Testing a template before a campaign is recommended because it allows the business to identify template, variable, recipient, or configuration problems before sending messages to a larger audience.

If a test message fails:
1. Check the recipient phone number.
2. Check the selected WhatsApp number.
3. Check whether the template is approved.
4. Check whether all template variables have valid values.
5. Check the error message returned by the system.
6. Check whether the account has sufficient balance if billing is applicable.

TEST MESSAGE REPORT:
To view test message results:
Go to Messaging -> Test Message Report.

The report provides information about test message delivery and status.

Common message states include:
- Sent
- Delivered
- Read
- Failed

Sent generally indicates that the message has been accepted for sending.

Delivered indicates that WhatsApp has reported delivery to the recipient's device.

Read indicates that the recipient has opened or read the message when read status is available.

Failed indicates that the message could not be sent or delivered successfully.

If a message remains in a particular state for some time, check the recipient number, WhatsApp number status, template status, and available error information.

CAMPAIGNS:
Campaigns allow businesses to send WhatsApp templates to multiple recipients.

The Campaign section includes:
- Create Campaign
- Campaign Lists
- Reports & Analytics

Sheet Campaigns are in the Sheets section, and automated sequences are in Drip Campaigns.

Campaigns are designed for bulk or audience-based WhatsApp communication.

Before launching a campaign, businesses should verify the selected WhatsApp number, template, recipient audience, variables, and campaign configuration.

CREATE CAMPAIGN:
To create a campaign:
Go to Campaigns -> Create Campaign.

The campaign creation process generally includes:
1. Enter campaign information.
2. Select the WhatsApp number.
3. Select the template.
4. Select the audience source.
5. Review recipients.
6. Configure template variables.
7. Review the campaign.
8. Launch the campaign.

Supported audience sources can include:
- Tags
- Excel files
- CSV files
- Manual phone numbers
- Google Sheets

The exact options available may depend on the account and implementation.

AUDIENCE SOURCES:
Tags can be used to select customers belonging to a particular customer segment.

Excel and CSV files can be used when the business has a prepared list of customer phone numbers and related information.

Manual numbers allow the business to provide recipient phone numbers directly.

Google Sheets can be used when customer or campaign data is maintained in a Google Sheet connected to AllChat.

Before launching a campaign, always review the final recipient list to reduce the risk of sending messages to incorrect, duplicate, or unintended recipients.

CAMPAIGN VARIABLES:
If the selected WhatsApp template contains variables, campaign data must provide the required values.

For example, if the template contains:
Hello {{1}}, your appointment is scheduled for {{2}}.

The campaign data should contain the customer name and appointment date.

If variable information is missing or incorrectly mapped, campaign messages may fail or contain incorrect information.

CAMPAIGN LIST:
To view existing campaigns:
Go to Campaigns -> Campaign Lists.

The Campaign List provides an overview of campaigns.

Campaign information can include:
- Campaign name
- Creation date
- Message count
- Sent messages
- Delivered messages
- Pending messages
- Failed messages
- Campaign status

The campaign list is useful for quickly checking the overall progress and status of campaigns.

CAMPAIGN REPORTS:
To view detailed campaign results:
Go to Campaigns -> Reports & Analytics.

Campaign Reports provide message-level or campaign-level delivery information.

Common campaign report statuses include:
- Replied
- Read
- Delivered
- Sent
- Pending
- Failed
- Invalid
- Duplicate

Replied indicates that a customer has responded to the message.

Read indicates that the message has been read when read information is available.

Delivered indicates successful delivery to the recipient.

Sent indicates that the message was accepted for sending.

Pending indicates that processing or delivery is still in progress.

Failed indicates that the message could not be sent successfully.

Invalid generally indicates that the recipient or message information is invalid.

Duplicate indicates that the recipient or record was detected as a duplicate according to the campaign processing rules.

If campaign messages fail, review the failed records and check the recipient number, template, template variables, WhatsApp number status, and error information.

SHEET CAMPAIGNS:
Sheet Campaigns allow businesses to use Google Sheets data as a campaign audience.

This is useful when customer information is maintained in a spreadsheet and the business wants to use that information directly for campaign processing.

Before using a Sheet Campaign, verify:
1. The correct Google Sheet is connected.
2. The correct sheet/tab is selected.
3. Required columns are available.
4. Phone numbers are valid.
5. Required template variables are available.
6. Duplicate or invalid records are reviewed.

AUTOMATION:
The Automation section allows businesses to create automated WhatsApp communication workflows.

Automation includes:
- Workflows
- AI Agent
- Tags

Opted-Out Numbers, Forms and Form Responses are in the Contacts section.

WORKFLOWS:
A workflow is an automated sequence of actions that runs based on a defined trigger.

A workflow can automatically perform actions such as sending messages, waiting for a period, applying tags, calling customers, collecting information through forms, or performing other supported actions.

Workflow components can include:
- Trigger
- Message
- URL Button
- Call Action
- Delay
- Inactivity
- Tag Action
- Opt-out Action
- Form Action
- Book Appointment

TRIGGER:
A Trigger determines when a workflow should start.

The exact triggers available can depend on the AllChat implementation.

A trigger can initiate the workflow when a supported event occurs, such as a customer interaction or another configured event.

MESSAGE NODE:
The Message Node sends a WhatsApp message to the customer.

A message node can be used to send supported WhatsApp content or templates according to the workflow configuration.

When configuring a message node, verify the selected message/template, required variables, and recipient context.

URL BUTTON:
The URL Button allows a customer to open a web link from a WhatsApp message.

URL buttons are useful for directing customers to:
- Websites
- Landing pages
- Forms
- Product pages
- Booking pages
- Payment pages
- Other supported web destinations

The URL should be reviewed before activating the workflow to make sure customers are directed to the intended destination.

CALL ACTION:
Call Action allows a workflow to initiate or provide a phone-call action for the customer depending on the configured implementation.

This can be useful when customers need to contact a business directly instead of continuing through WhatsApp.

DELAY:
The Delay node pauses workflow execution for a configured period.

Delay can be used to prevent messages from being sent immediately after a previous action.

For example, a workflow can send one message, wait for a defined period, and then continue to another action.

INACTIVITY:
The Inactivity node allows a workflow to continue when a customer does not respond within a configured period.

This can be useful for follow-up communication.

For example:
1. Send a message.
2. Wait for customer response.
3. If the customer does not respond for the configured period, continue the workflow.

TAG ACTION:
Tag Action applies a tag to a customer automatically during workflow execution.

Tags can be used to categorize and segment customers.

Examples of tags include:
- Interested
- VIP
- Lead
- Follow-up
- Customer
- Purchase Completed

Tags can later be used for audience segmentation and campaign targeting.

OPT-OUT ACTION:
Opt-out Action can be used to prevent or manage automated communication for customers who do not want to receive further automated messages.

Businesses should respect customer opt-out requests and keep their opt-out information updated.

FORM ACTION:
Form Action presents a form to a customer as part of a workflow.

Forms can be used to collect customer information such as:
- Name
- Phone number
- Email
- Address
- Preferences
- Other business-specific information

Form responses can be reviewed from:
Contacts -> Form Responses.

CREATE WORKFLOW:
To create a workflow:
Go to Automation -> Workflows and create a new workflow.

The general workflow creation process is:
1. Create a new workflow.
2. Define the workflow name.
3. Configure the trigger.
4. Add required action nodes.
5. Configure each node.
6. Connect the nodes.
7. Review the workflow.
8. Test the workflow where supported.
9. Activate the workflow.

Before activating a workflow, verify that the trigger, message content, variables, delays, conditions, tags, forms, and other actions are configured correctly.

TAGS:
Tags allow businesses to categorize and segment customers.

Examples:
- Interested
- VIP
- Lead
- New Customer
- Existing Customer
- Follow-up Required

Tags can be manually assigned or automatically assigned through workflows.

Tags can also be used as an audience source for campaigns.

To manage tags:
Go to Automation -> Tags.

OPT-OUT NUMBERS:
Opt-out numbers are customers who have requested not to receive automated communication.

To view opt-out numbers:
Go to Contacts -> Opted-Out Numbers.

Opt-out data should be kept updated and should be considered when preparing campaign audiences and automated communication.

Businesses should avoid sending unwanted automated communication to customers who have opted out.

FORMS:
Forms allow businesses to collect customer information through WhatsApp workflows.

To manage forms:
Go to Contacts -> Create Form.

A form can contain multiple fields depending on the business requirement.

Forms can be used for:
- Lead collection
- Customer information
- Enquiries
- Booking information
- Feedback
- Registration
- Qualification
- Other business processes

FORM RESPONSES:
Form responses can be viewed from:
Contacts -> Form Responses.

Form Responses allow businesses to review information submitted by customers through workflow forms.

GOOGLE SHEETS INTEGRATION:
AllChat can integrate with Google Sheets to exchange and maintain campaign, customer, form, and reporting information.

To manage integrations:
Go to Integrations (at the bottom of the sidebar, under Account).

Google Sheets integration can be used for:
- Campaign audiences
- Campaign reporting
- Customer information
- Form responses
- Data synchronization

SHEET SYNCHRONIZATION:
Sheet Synchronization allows AllChat and Google Sheets to exchange supported information.

Depending on the configuration, synchronized information may include:
- Customer information
- Campaign results
- Message status
- Form responses
- Other supported reporting information

When synchronization is not working, check that:
1. The Google account is connected.
2. The correct Google Sheet is selected.
3. The required permissions are available.
4. The selected sheet/tab exists.
5. Required columns are present.
6. The integration is still active.

SHEET REPORTS:
Sheet Reports allow campaign reporting information to be maintained inside Google Sheets.

To access Sheet Reports:
Go to Sheets -> Campaign List and open the campaign report, or go to Sheets -> Sheet Sync Manager.

Sheet Reports are useful for businesses that want to maintain campaign reporting data in spreadsheet format for analysis, sharing, or internal reporting.

REPORTS:
Reports are spread across the sections they belong to:
- Campaign reports: Campaigns -> Reports & Analytics
- Drip campaign reports: Drip Campaigns -> Drip Reports
- Form responses: Contacts -> Form Responses
- Sheet campaign reports: Sheets -> Campaign List
- Test message results: Messaging -> Test Message Report
- Spending and recharges: Transactions

Reports should be reviewed regularly to understand campaign performance, delivery status, failures, customer responses, and other communication activity.

TRANSACTIONS:
Transactions provide visibility into account balance activity.

Transaction information can include:
- Balance
- Recharge
- Spent amount
- Transaction date
- Transaction status
- Other supported billing information

Transactions help businesses understand how their AllChat account balance is being used.

BILLING & BALANCE:
To view account billing and balance:
Go to Settings -> Billing & Balance, or open Transactions for the full history.

Billing & Balance can show:
- Available balance
- Total amount recharged
- Total amount spent

The available balance represents the amount currently available for applicable paid activity.

If a campaign or message cannot be processed because of insufficient balance, check the Billing & Balance section and recharge the account if required.

RECHARGE:
Businesses can add balance to their AllChat account through the supported recharge process.

After a recharge, the balance and transaction information should update according to the system's processing.

If a recharge does not appear immediately, check the transaction status and recharge history before attempting another payment.

RECHARGE HISTORY:
To view previous recharge activity:
Go to Transactions (Transaction History).

Recharge History can show:
- Recharge amount
- Recharge date
- Transaction status
- Previous recharge activity

If a recharge is missing, check the payment status and transaction information.

SETTINGS:
The Settings section contains account and integration configuration options.

Settings can include:
- WhatsApp Numbers
- Billing & Balance
- Other account configuration options

Recharge history is in Transactions, and connected apps are on the Integrations page.

WhatsApp Numbers is used to manage connected WhatsApp numbers.

Billing & Balance is used to view available account balance and billing information.

Transactions is used to review previous recharges and spending.

The Integrations page is used to manage connected services such as Google Sheets and Razorpay.

TROUBLESHOOTING - TEMPLATE NOT AVAILABLE:
If a template is not available:
1. Check whether the template exists.
2. Search using the correct template name.
3. Check the selected WhatsApp number.
4. Check whether the template belongs to the correct WhatsApp Business Account.
5. Check the template approval status.
6. Check the template language.
7. Check whether the template has synchronized correctly.

TROUBLESHOOTING - TEST MESSAGE FAILED:
If a test message fails:
1. Verify the recipient phone number.
2. Verify the WhatsApp number selected in AllChat.
3. Verify that the template is approved.
4. Verify all template variables.
5. Check whether the recipient number is valid.
6. Check the available account balance.
7. Review the error message returned by the system.
8. If the problem continues, verify the WhatsApp Business Account and phone number configuration.

TROUBLESHOOTING - CAMPAIGN FAILED:
If campaign messages fail:
1. Go to Campaigns -> Reports & Analytics.
2. Identify the failed records.
3. Check recipient phone numbers.
4. Check whether the template is approved.
5. Check template variables.
6. Check the connected WhatsApp number.
7. Check the campaign audience.
8. Check account balance.
9. Review the error information available for failed messages.

TROUBLESHOOTING - CAMPAIGN NOT SENDING:
If a campaign is created but messages are not being processed:
1. Check campaign status.
2. Check whether the campaign is paused or still processing.
3. Check the selected WhatsApp number.
4. Check template availability.
5. Check recipient data.
6. Check account balance.
7. Check whether the campaign contains valid recipients.
8. Review Campaign Reports for failures or pending records.

TROUBLESHOOTING - INVALID NUMBERS:
If recipients are marked as invalid:
1. Check that phone numbers contain the correct country code.
2. Remove unnecessary spaces or unsupported characters.
3. Check for incomplete phone numbers.
4. Check whether the number belongs to the intended recipient.
5. Review the campaign data source for incorrect formatting.

TROUBLESHOOTING - DUPLICATE NUMBERS:
If campaign records are marked as duplicate:
1. Review the audience source.
2. Check whether the same phone number appears multiple times.
3. Remove duplicate records where necessary.
4. Re-upload or update the audience data if required.

TROUBLESHOOTING - WORKFLOW NOT RUNNING:
If a workflow is not running:
1. Check whether the workflow is activated.
2. Check the trigger configuration.
3. Check whether the triggering event actually occurred.
4. Check each connected node.
5. Check message/template configuration.
6. Check required variables.
7. Check delays and inactivity settings.
8. Check whether the customer is opted out.
9. Review any available workflow execution information.

TROUBLESHOOTING - FORM NOT WORKING:
If a form does not work:
1. Check whether the form exists.
2. Check whether the form is configured correctly.
3. Check the Form Action in the workflow.
4. Check whether the workflow is active.
5. Check the form fields.
6. Check whether the customer can access the form.
7. Check Form Responses after submission.

TROUBLESHOOTING - GOOGLE SHEETS NOT SYNCHRONIZING:
If Google Sheets data is not synchronizing:
1. Go to Integrations (at the bottom of the sidebar, under Account).
2. Check whether Google Sheets is connected.
3. Check the connected Google account.
4. Verify the selected spreadsheet.
5. Verify the selected sheet/tab.
6. Verify required columns.
7. Check whether permissions are still valid.
8. Reconnect the integration if necessary.
9. Check whether synchronization is currently processing.

TROUBLESHOOTING - BALANCE ISSUE:
If the account balance appears incorrect:
1. Go to Settings -> Billing & Balance, or open Transactions for the full history.
2. Check the available balance.
3. Open Transactions (Transaction History).
4. Check recent recharge transactions.
5. Check transaction status.
6. Compare recharge and spending activity.
7. If the transaction status does not match the expected result, contact AllChat support.

BEST PRACTICES - WHATSAPP TEMPLATES:
Always test a template before using it in a large campaign.

Use meaningful template names so templates can be identified easily.

Keep template content clear and relevant to the intended communication.

Make sure variables are correctly configured and mapped.

Do not assume a template is available immediately after creation. Check its approval and availability status before using it.

BEST PRACTICES - CAMPAIGNS:
Always review the audience before launching a campaign.

Use meaningful campaign names.

Verify the selected WhatsApp number.

Verify the selected template.

Verify all template variables.

Check for duplicate and invalid phone numbers.

Review campaign reports after sending.

Monitor failed and pending messages.

Avoid sending campaigns to customers who should not receive automated communication.

BEST PRACTICES - TAGS:
Use meaningful and consistent tag names.

Avoid creating many duplicate tags with slightly different names.

Use tags to create clear customer segments.

Examples include:
Interested
Lead
VIP
Existing Customer
Follow-up
Purchase Completed

BEST PRACTICES - WORKFLOWS:
Keep workflows simple and easy to understand.

Use meaningful workflow names.

Test workflows before activation.

Check every node and connection.

Verify message content and variables.

Use delays where appropriate.

Keep opt-out handling in mind.

Review workflow behavior after activation.

BEST PRACTICES - FORMS:
Only collect information that is required for the business process.

Use clear field names.

Keep forms simple for customers.

Review Form Responses regularly.

Make sure the Form Action is correctly connected to the workflow.

BEST PRACTICES - GOOGLE SHEETS:
Keep spreadsheet columns organized.

Use consistent phone number formatting.

Avoid unnecessary duplicate records.

Do not rename required columns without checking the integration requirements.

Verify that the correct spreadsheet and sheet/tab are selected.

Review synchronization results regularly.

DRIP CAMPAIGNS:
Drip Campaigns are automated message sequences that are sent to each contact over time. For example, a welcome message today, an offer in 2 days and a reminder in a week.

To manage drip campaigns:
Go to Drip Campaigns -> Drip Campaign List.

From the Drip Campaign List you can open a drip campaign's report, pause it (a paused drip campaign can be edited), stop it for everyone, duplicate it, or delete it.

CREATE DRIP CAMPAIGN:
To create a drip campaign:
Go to Drip Campaigns -> Create Drip Campaign.

The general process is:
1. Enter a unique name, for example New lead nurture. Two drip campaigns cannot have the same name.
2. Select the WhatsApp number that will send the messages.
3. Choose who gets the sequence: include contacts with selected tags, exclude contacts with other tags, upload a file, or use a Google Sheet link.
4. Add the message steps. Each step uses an approved WhatsApp template and a wait time after the previous step.
5. Fill the template variables. A variable can use the same text for everyone or any column from your file or sheet.
6. Use Preview to check each step. Steps can be moved up or down, duplicated or removed.
7. Save the drip campaign. It stays a draft, and nothing is sent, until you start it.

Supported upload files are CSV, Excel (.xlsx, .xls, .xlsm, .xlsb), ODS, TSV and TXT, with up to 50,000 rows.

To use a Google Sheet, set the sheet's sharing to Anyone with the link (Viewer), paste the link, and use Re-fetch to load new columns. Auto-fetch can keep adding new rows from the sheet.

Changes to a running drip campaign apply from each contact's next step.

DRIP CAMPAIGN REPORTS:
To view drip campaign results:
Go to Drip Campaigns -> Drip Reports.

Drip Reports show delivery, reads, replies and per-contact progress for drip campaigns that have been started. They include:
- Totals for contacts, messages sent, delivered, replied, opted out and stopped
- Performance by step: how each message in the sequence performed
- Contact status: where every enrolled contact is in the sequence
- Search by name, number or sheet field, and filters

Reports can be downloaded as a CSV file, added as a tab in your connected All Reports Google Sheet, or exported to a separate Google Sheet for that campaign.

E-COMMERCE:
The E-commerce section lets a business sell on WhatsApp. It contains:
- Products
- Categories
- Catalogues
- WhatsApp Templates (commerce templates)
- WhatsApp Shop
- Orders

The usual setup is: add products, group them into categories and catalogues, connect a catalogue to your WhatsApp number in WhatsApp Shop, then send products to customers using commerce templates. Customer carts arrive in Orders.

PRODUCTS:
To manage products:
Go to E-commerce -> Products.

When adding a product you can enter:
- Product information: name, description, brand or supplier, category and tags
- Product images: up to 10 JPG, PNG or WebP images, each 5 MB or smaller
- Pricing and inventory: selling price, original price, your cost, currency, SKU, barcode (UPC or EAN) and stock
- Options and variations: options such as Color, Size or Material. Their combinations become variants, and every variant can have its own price, SKU, barcode and stock
- Shipping and weight for physical products
- Extra details such as material, warranty or dimensions
- Search engine listing: the title, description and URL shown in search results

CATEGORIES AND CATALOGUES:
Categories group similar products, for example Home & kitchen.
To manage categories: Go to E-commerce -> Categories.

Catalogues are collections of products, for example Summer Collection, that can be synced with WhatsApp.
To manage catalogues: Go to E-commerce -> Catalogues. Give the catalogue a name and description, then search for and add products.

WHATSAPP SHOP:
WhatsApp Shop holds the shop settings for each connected WhatsApp number.

To set it up:
Go to E-commerce -> WhatsApp Shop.

Here you can connect a catalogue to your WhatsApp number, choose whether the catalog is shown to customers, and enable or disable the cart. If commerce settings are not available for a number, check that the number is connected correctly and that the Meta Commerce Catalog integration is set up.

COMMERCE TEMPLATES:
Commerce templates are WhatsApp templates that show your products, such as product carousels.

To create them:
Go to E-commerce -> WhatsApp Templates.

A commerce template uses a synced catalogue. You can add product cards with card text (up to 160 characters), a header, an optional footer, and buttons such as Link to website, View product (opens in WhatsApp) or quick replies. Template names can only use lowercase letters, numbers and underscores, for example summer_sale_carousel. Templates must be approved by Meta before use.

ORDERS:
WhatsApp orders appear when a customer sends a cart from your WhatsApp catalog.

To view orders:
Go to E-commerce -> Orders.

Orders shows the number of orders, new orders waiting to be confirmed, order value and amount collected. You can search by order number, phone number or name, and open an order to see its details and update its status.

ORDER SETTINGS:
Order Settings control how checkout runs in WhatsApp after a customer sends a cart.

To open them, go to E-commerce -> Orders and open Order settings.

Order Settings include:
- Checkout in chat
- Cash on delivery
- Online payment through Razorpay payment links. Add your Razorpay key, then in Razorpay -> Webhooks add the webhook URL shown in AllChat with the event payment_link.paid, and enter the same webhook secret in AllChat
- Order number format
- Status updates after 24 hours, which need an approved Utility template. Meta usually approves Utility templates within minutes

AI AGENT:
AI Agents are custom AI assistants that reply to your customers on WhatsApp using your own business information.

To create an AI Agent:
Go to Automation -> AI Agent.

The general process is:
1. Enter the agent name or title, for example Alex from AllChat.
2. Choose the language, English or Hindi.
3. Enter your support email.
4. Fill Company Details and Information (Knowledge Base): what your company does, your services, contact information and anything customers ask about. The agent answers from this information.
5. Enter a Fallback Message, sent when the agent does not know the answer. The [email] placeholder is replaced with your support email.
6. Save the agent. You can edit, deactivate or delete it later.

The number of AI Agents depends on your plan. If the agent limit is reached, delete an existing agent or contact the admin.

LEAD MANAGEMENT:
Lead Management helps you organise contacts and manage your sales pipeline.

To open it:
Go to Leads -> Lead Pipeline.

In the Lead Pipeline you can:
- Create Lead Types, for example Hot Lead, Interested or Follow-up, and set a lead source such as Website, Google Ads or Referral
- Configure keywords so incoming WhatsApp messages place contacts into a Lead Type automatically
- Add contacts manually with name, phone number and notes, and edit or delete them
- Filter by Lead Type or campaign, and search by name, number or campaign
- Transfer a lead to another team member
- Add follow-up reminders and record follow-up activity
- Export a Lead Type report to Excel

KEYWORD MATCHING:
Lead Types can match incoming messages by keyword in two modes. Both ignore letter casing.
- Exact: the complete incoming message must equal the keyword.
- Include: the keyword can appear anywhere in the message. Include also matches inside phrases, so the keyword interested also matches not interested.

ACTIVITY CALENDAR:
The Activity Calendar keeps track of customer conversations, completed follow-ups and your team's daily activity.

To open it:
Go to Leads -> Calendar.

Click any activity label to view its details: customer information, lead type, person contacted, outcome, conversation summary and the next follow-up. Activity dates are based on the recorded interaction date.

FOLLOW-UP REMINDERS:
You can add follow-up reminders for leads. Due reminders appear in the reminder center in the dashboard so you don't miss a follow-up.

APPOINTMENTS:
Appointments let customers book time slots with your business in WhatsApp chat, and let you book appointments manually.

To manage appointments:
Go to Appointments.

From the Appointments page you can:
- See today's appointments and the next 7 days on a calendar
- Book an appointment manually
- Mark appointments as completed or delete them
- Set slot length (minutes), bookings per slot, minimum notice (minutes) and how far ahead customers can book (days)
- Mark closed days, busy days and busy hours
- Set a default service name
- Choose what happens when no slots are free
- Send a booking confirmation
- Add appointment reminders
- Choose which WhatsApp number sends reminders and wishes

Messages to customers outside the 24-hour window need an approved WhatsApp template. Without a template, a plain-text message is sent only if the customer messaged in the last 24 hours.

To let customers book in chat, add the Book Appointment node to a workflow.

BIRTHDAY WISHES:
Appointments can ask for the customer's date of birth while booking (the customer can skip it). You can then send a WhatsApp wish on the customer's birthday, at a chosen hour of the day, using a template or a plain-text message. Birthdays today are shown on the Appointments page.

BOOK APPOINTMENT NODE:
The Book Appointment workflow node lets a customer book an appointment inside a WhatsApp conversation. You can set what is being booked, an opening message and a custom confirmation message. The node's right handle continues the workflow after the booking is done.

TEAM USERS:
Team Users lets you create, manage and monitor sub-users for your team.

To manage users:
Go to Team -> Users.

You can create a sub-user, set their limits, change their password and activate or deactivate them. A sub-user's limits cannot exceed your own account limits. Sub-users use the parent account's wallet, so the wallet balance is shared.

TEAM INBOX:
Team Inbox is an internal chat between you and your team members. It is not sent to customers.

To open it:
Go to Team -> Team Inbox.

Use New Message to start a conversation. You can send it to the entire team or pick one person for a private message, and attach a file.

INTEGRATIONS PAGE:
The Integrations page connects AllChat with apps you already use for chat, sales, payments and automation.

To open it:
Go to Integrations (at the bottom of the sidebar, under Account).

You can search apps and filter by All apps, Available now, Connected or Coming soon. Integrations available now include WhatsApp Business API, Meta Commerce Catalog, Razorpay, Google Sheets, Excel and CSV import, AllChat Forms, Google Forms, Typeform, Jotform, AllChat AI Agent, Zapier, Make, Pabbly Connect, n8n, Outgoing Webhooks, the AllChat REST API, Slack and Microsoft Teams. Apps such as Shopify, WooCommerce, HubSpot, Zoho CRM, Instagram and Stripe are coming soon, and you can request them from the page.

Some integrations, such as Google Sheets, can be turned off for your account by your administrator.

GOOGLE BUSINESS:
The Google Business section shows how your business does on Google Maps. You do not sign in to Google: write the name and city of your business once and choose it. It contains:
- Overview & Tips: your rating, others near you, and key points to improve
- Google Reviews: read your reviews. Press Update now to get the newest ones. To answer a review, press Answer on Google
- Improve My Rating: your next goal, key points, a to-do list whose ticks are saved, and messages to copy. It uses no searches
- Nearby Comparison: your stars and reviews against similar businesses within 1 to 20 km

Your business and its loaded reviews stay saved, so you find it only once. Finding your business, loading or updating reviews and comparing use 1 search each. Your profile, opening hours, posts and photos are changed on Google itself.

SHEET SYNC:
The Sheets section works with Google Sheets. It contains:
- Sheet Sync Manager: connect and manage the Google Sheets synced with AllChat
- Sheet Configurations: the saved sheet sync settings
- Create Campaign: send a campaign to the contacts in a Google Sheet
- Campaign List: sheet campaigns and their reports

TRANSACTION HISTORY:
To see recharges, campaign usage and message charges:
Go to Transactions.

It shows the current balance, total recharged, total spent, the total charged for service messages (messages without a template), a chart of money in, money out and service messages for the last 30 days, where the money went by source, and a searchable list of all transactions.

QUICK SEARCH:
Press Ctrl + K anytime to open quick search and jump to any page in AllChat.

SUPPORT CONTACT:
If the assistant cannot answer a question, or the question needs account-specific information such as your current balance or the exact reason a message failed, contact AllChat support.

Support Email: hello@allchat.in

MENU STRUCTURE:
The AllChat sidebar menu is:

Overview and Integrations

Messaging: Live Chat, Create Templates, View Templates, Send Test Message, Test Message Report

Campaigns: Create Campaign, Campaign Lists, Reports & Analytics

Drip Campaigns: Create Drip Campaign, Drip Campaign List, Drip Reports

E-commerce: Products, Categories, Catalogues, WhatsApp Templates, WhatsApp Shop, Orders

Automation: Workflows, AI Agent, Tags

Contacts: Opted-Out Numbers, Create Form, Form Responses

Sheets: Sheet Sync Manager, Sheet Configurations, Create Campaign, Campaign List

Leads: Lead Pipeline, Calendar

Appointments

Team: Users, Team Inbox

Transactions and Settings
`;
