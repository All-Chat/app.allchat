// AllChat documentation used by the Alex help assistant (components/Chatbot.tsx).
// Loaded lazily, so it never adds to the first page load.
// Section headers are ALL-CAPS lines ending with a colon; each section becomes one searchable chunk.
// A new page in the menu needs an answer here: scripts/chatbot-test.ts checks it.
import { categories } from "@/components/navConfig";

export const rawDocumentation = `
AllChat is a WhatsApp communication, automation, campaign, and customer management platform designed to help businesses manage their WhatsApp communication from a single dashboard. AllChat allows businesses to connect WhatsApp Business accounts, manage conversations, create and use WhatsApp templates, send individual test messages, run bulk campaigns, create automated workflows, manage tags, collect customer information through forms, view reports, synchronize information with Google Sheets, and manage account billing and balance. AllChat also includes Drip Campaigns (automated message sequences), E-commerce (products, catalogues, WhatsApp Shop and orders), AI Agents that answer customers, Lead Management with an activity calendar, Appointments with reminders and birthday wishes, Team users and a Team Inbox, customer support with tickets, calls and ratings, Facebook, Instagram and Telegram, Meta ads, QR codes, loyalty points, and an Integrations page.

AllChat is organized into multiple major sections including Overview, Integrations, Chats, Customer Support, Templates, Flows & Forms, Campaigns, Campaign Tools, Drip Campaigns, E-commerce, Automation, Customers, Segments, Sheets, Leads, Appointments, Sales & Reviews, QR Codes, Social Media, Telegram, Meta Ads, Lead Ads, Team, Transactions, and Settings. The exact features available to a user can depend on their account configuration and connected WhatsApp Business account.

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

CHATS AND TEMPLATES:
The Chats section has Live Chat, Website Chat Widget, Send Test Message and Test Message Report.
The Templates section has Create Templates, View Templates, Template Library, Carousel Template and Template Groups.
The Flows & Forms section has Flows, Flow Responses, Create Form and Form Responses. Flow Responses shows what customers answered in Flows and can be downloaded.

LIVE CHAT:
Live Chat allows team members to manage incoming WhatsApp conversations and communicate directly with customers.

To use Live Chat:
Go to Chats -> Live Chat.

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
Go to Templates -> Create Templates.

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
Go to Templates -> View Templates.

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
Go to Chats -> Send Test Message.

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
Go to Chats -> Test Message Report.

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

Opted-Out Numbers are in the Customers section. Forms and Form Responses are in the Flows & Forms section.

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
Flows & Forms -> Form Responses.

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
Go to Customers -> Opted-Out Numbers.

Opt-out data should be kept updated and should be considered when preparing campaign audiences and automated communication.

Businesses should avoid sending unwanted automated communication to customers who have opted out.

CREATE FORM:
Forms allow businesses to collect customer information through WhatsApp workflows.

To manage forms:
Go to Flows & Forms -> Create Form.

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
Flows & Forms -> Form Responses.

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
Go to Sheets -> Sheet Reports.

Sheet Reports are useful for businesses that want to maintain campaign reporting data in spreadsheet format for analysis, sharing, or internal reporting.

REPORTS:
Reports are spread across the sections they belong to:
- Campaign reports: Campaigns -> Reports & Analytics
- Drip campaign reports: Drip Campaigns -> Drip Reports
- Form responses: Flows & Forms -> Form Responses
- Sheet campaign reports: Sheets -> Sheet Reports
- Test message results: Chats -> Test Message Report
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
- Plan and Billing
- Alerts, Business details, Security and Legal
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
- Online Stores (Shopify and WooCommerce)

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

SHIPPING APPS:
You can book couriers for orders with Shiprocket, Delhivery, NimbusPost or iThink Logistics. You need your own account there, and the courier cost is taken from that account.
To connect one, go to E-commerce -> Orders and open Shipping apps. Enter the login or key, then choose the pickup place.
Then open a new or confirmed order and click Ship this order. Check the address, enter weight and size, see the prices and book the courier. You can print the label and cancel the parcel before pickup.
AllChat checks where the parcel is every 2 hours. When it is picked up the order becomes Shipped, and when it arrives Delivered. The customer gets the WhatsApp update.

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
6. Save the agent. After that it can also learn from a PDF or your website. You can edit, deactivate or delete it later.

The number of AI Agents depends on your plan. If the agent limit is reached, delete an existing agent or contact the admin.

AI TOKENS:
Every AI answer uses AI tokens: input tokens for what the AI reads (the question and your business information) and output tokens for what it writes. Longer information and longer answers use more. Listening to a voice note counts 3 times. When the answer is not found at first in a big PDF or website, the AI reads more of it, which uses about 3 to 4 times more tokens for that reply. The test chat and the AI help in Live Chat use tokens too. No own AI key is needed.

To buy AI tokens:
Go to Settings -> Billing -> AI tokens. The tokens that are left are also shown in Automation -> AI Agent.
Enter an amount from 500 rupees. It is taken from your balance: 500 rupees give 50 lakh tokens, 45 lakh input and 5 lakh output. This is enough for about 2,400 to 6,400 text replies, depending on how much business information the AI reads. If your balance is too small, first add balance in Settings -> Billing.

When the input or the output tokens are finished, the AI stops answering your customers until you buy more. You get an alert before that and when it happens.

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

You can search apps and filter by All apps, Available now, Connected or Coming soon. Integrations available now include WhatsApp Business API, Meta Commerce Catalog, Razorpay, Google Sheets, Excel and CSV import, AllChat Forms, Google Forms, Typeform, Jotform, AllChat AI Agent, Zapier, Make, Pabbly Connect, n8n, Outgoing Webhooks, Slack and Microsoft Teams. Apps that are not ready yet are shown under Coming soon, and you can request them from the page. Shopify and WooCommerce are connected under E-commerce -> Online Stores, and Facebook and Instagram under Social Media -> Connected Accounts.

Some integrations, such as Google Sheets, can be turned off for your account by your administrator.

SHEET SYNC MANAGER:
Connect and manage the Google Sheets that work with AllChat.
Go to Sheets -> Sheet Sync Manager.

SHEET CONFIGURATIONS:
The saved settings of your sheet syncs.
Go to Sheets -> Sheet Configurations.

CREATE CAMPAIGN FROM A GOOGLE SHEET:
Send a campaign to the contacts in a Google Sheet.
Go to Sheets -> Create Campaign. Your sheet campaigns are under Sheets -> Campaign List.

TRANSACTION HISTORY:
To see recharges, campaign usage and message charges:
Go to Transactions.

It shows the current balance, total recharged, total spent, the total charged for service messages (messages without a template), a chart of money in, money out and service messages for the last 30 days, where the money went by source, and a searchable list of all transactions.

WEBSITE CHAT WIDGET:
A floating WhatsApp button for your website. Visitors tap it, WhatsApp opens with your number and a ready message, and the chat lands in Live Chat.

Go to Chats -> Website Chat Widget.
1. Pick your WhatsApp number, the text, the colour and a greeting.
2. Copy the one line of code.
3. Paste it on your website. It works with WordPress, Shopify, Wix or any site.

LIVE CHAT TOOLS:
In an open conversation under Chats -> Live Chat you can:
- Reply to, react to or star a single message, and search in the chat
- Send photos, videos, files, your location, a contact card, buttons, products, a form or a template
- Send a payment link or a quotation
- Send a message later, at a time you choose
- Save and use quick replies
- Write a private note that only your team sees
- Let AI write a reply for you to check, improve your text, or make a short summary
- Pin a chat, mark it as Done or unread, get reminded later, give it to a team member, make a ticket, or block the customer

If the customer has not written in the last 24 hours, WhatsApp only allows an approved template.

CHAT SETTINGS:
Chat Settings decide how your team works with chats. Only the main account can change them.

Go to Customer Support -> Chat Settings.
- Give every new chat to a team member by itself (chat assignment)
- Show blue ticks when you read a message, and typing while you write
- Warn you when a ticket is open for too long
- Limit how many offers one customer gets
- Get the daily summary of your day on WhatsApp

PHONE APP:
Use the dashboard as an app on your phone or computer, with alerts also when it is closed.

Go to Customer Support -> Phone App and follow the steps to install it and switch the alerts on. On an iPhone, first add it to the home screen and open it from there, because alerts only work in the app.

TICKETS:
Tickets are customer requests that stay on the list until they are solved.

Go to Customer Support -> Tickets.

Make a ticket in Live Chat, in the menu with three dots, or let a workflow ask the customer. You can add a note for your team and tell the customer on WhatsApp when it is solved.

WHATSAPP CALLS:
Take WhatsApp calls from customers in your browser, and call them back.

Go to Customer Support -> WhatsApp Calls and switch calls on for your number.

Allow the microphone in your browser and keep the page open. Your number must be allowed to use calling by Meta. Calling customers yourself costs money by the minute, so your admin has to allow it.

AWAY MESSAGE:
When your business is closed, customers get an automatic answer at once.

Go to Customer Support -> Away Message. Set your open hours for each day, a holiday if you like, and your text.

It is only sent when no workflow and no AI Agent answers, and at most once in 8 hours to each customer.

CHAT RATINGS:
Customers rate a chat with 1 to 5 stars, as feedback for your team.

Go to Customer Support -> Chat Ratings. The question can be sent when a chat is marked as Done, or by hand from the menu with three dots in a chat. After 4 or 5 stars you can send your review link. With 1 or 2 stars the chat opens again so you can help quickly.

TEMPLATE TYPES AND BUTTONS:
When you create a template under Templates -> Create Templates, first choose the category:
- Marketing: offers and news, also with a catalogue, a carousel or a flow
- Utility: messages about an order or account, order status and payment
- Authentication: login codes (OTP) with copy code, one-tap or zero-tap auto-fill

Buttons can be a custom reply, visit website, call on WhatsApp, call phone number, complete a flow, copy an offer code, request a payment or share contact info.

TEMPLATE LIBRARY:
Ready-made templates written by Meta.

Go to Templates -> Template Library. Search for one, look at the preview, give it a name and add it to your templates.

CAROUSEL TEMPLATE:
A carousel is one message with up to 10 photo or video cards to swipe. You don't need products or an online shop for it.

Go to Templates -> Carousel Template. Write the text, add the cards with their photo or video and buttons, and send it to Meta for approval.

The campaign report shows which card a customer tapped, also when all cards have the same button. For cards with your shop products use E-commerce -> WhatsApp Templates.

TEMPLATE GROUPS:
Put templates together, like all Diwali offers, and see their results as one.

Go to Templates -> Template Groups. Give the group a name and a description, and choose the templates.

FLOWS:
WhatsApp flows are screens with questions that open inside WhatsApp, for sign-ups, surveys and bookings.

Go to Flows & Forms -> Flows.
1. Create a flow and add your screens and questions.
2. Save it as a draft and look at the preview.
3. Publish it. After that it can't be changed any more, only copied.
4. Put it in a template with the button Complete flow, and send the template.

FLOW RESPONSES:
Flow Responses shows what customers answered in your flows.

Go to Flows & Forms -> Flow Responses. Search by phone number or answer, see the answers for each day, and download them.

REPEATING CAMPAIGNS:
Send a campaign again every day, week or month by itself.

Go to Campaign Tools -> Repeating Campaigns and choose the campaign and the time. It goes to the same people each time. Who wrote STOP is left out.

CAMPAIGN TEST A/B:
Send two versions to a few people. The better one goes to everyone else by itself.

Go to Campaign Tools -> Campaign Test (A/B). Choose the two templates, the people, and how the better one is chosen.

LIMITED-TIME OFFER:
A WhatsApp template with a countdown, a coupon code to copy and a link.

Go to Campaign Tools -> Limited-time Offer. Add a photo or video if you like, the text, the code and the link, then send it to Meta for approval.

LINK SHORTENER:
Make a long link short and see how many people open it.

Go to Campaign Tools -> Link Shortener. Paste the link, and choose your own ending if you like. The clicks are counted for you.

ALL CONTACTS:
Everyone who has messaged you or was added by you.

Go to Customers -> All Contacts. You can:
- Import contacts from an Excel or CSV file with columns like Name, Phone, Email and Tags
- Export, edit and tag contacts
- Add custom fields, like City or Budget
- Merge duplicates, when the same number is saved in different ways

SEGMENTS:
A segment is a group of contacts made with conditions, like everyone who replied in the last 7 days but has no order. It updates by itself.

Go to Segments -> Create Segment, choose the people and add your conditions. All your groups are under Segments -> Segment List. In a campaign, pick it under Load from segment.

ONLINE STORES - SHOPIFY AND WOOCOMMERCE:
Connect Shopify or WooCommerce to send order confirmations, cash on delivery checks, shipping updates and cart reminders on WhatsApp.

Go to E-commerce -> Online Stores and connect your store, then choose an approved template for each message. Each message is charged from your balance like any template message.

QUOTATIONS:
A quotation is a price offer that the customer can accept and pay in the chat.

Make one in Live Chat with the button Quotation. See all of them under Sales & Reviews -> Quotations.

LOYALTY POINTS:
Customers collect points when they buy, and use them for money off.

Go to Sales & Reviews -> Loyalty Points. Set how many points a customer gets and what they are worth. Points can be given by themselves for paid orders and payment links, or by hand.

QR GENERATOR:
Make QR codes for links, WhatsApp, UPI payments, Wi-Fi, contact cards and more, with your own colours, logo and frame.

Go to QR Codes -> QR Generator. You can also make many QR codes in bulk.

SMART QR:
A Smart QR opens a page of your shop with your links, like WhatsApp, Instagram, Google reviews, menu and UPI. It can also have a stamp card with rewards and a gift wheel. You can change the page later, and your printed QR stays the same.

Go to QR Codes -> Create Smart QR. All of them, with their scans, customers and stamps, are under QR Codes -> Smart QR List.

CONNECTED ACCOUNTS - FACEBOOK AND INSTAGRAM:
Connect your Facebook Pages, Instagram accounts and ad accounts.

Go to Social Media -> Connected Accounts and log in with Facebook. Only the account owner can connect. The Facebook login lasts 60 days; then connect again to keep ads working.

CREATE POST AND CONTENT CALENDAR:
Write one post and publish it on your Facebook Pages and Instagram accounts, now or later.

Go to Social Media -> Create Post. You can publish photos, a carousel, a video, a reel or a story, with hashtags and a first comment.

Social Media -> Content Calendar shows everything you scheduled, published or saved as a draft.

SOCIAL INBOX AND COMMENTS:
Social Media -> Social Inbox shows the Messenger and Instagram direct messages of all your accounts in one place, and you can reply there.

Social Media -> Comments lets you read, like, reply to, hide and delete comments on your posts, like your posts, and send a person one private message.

HASHTAGS, INFLUENCERS, EVENTS AND PRODUCT TAGS:
Social Tools -> Hashtag Search shows public Instagram posts with a hashtag (30 different hashtags in 7 days).

Social Tools -> Influencers finds Instagram creators and asks them for partnership ads.

Social Tools -> Instagram Events makes an event that people can ask a reminder for.

In Create Post, "Tag products" puts products of your Instagram Shop on a photo or video.

MESSENGER OFFERS AND UPDATES:
Social Tools -> Messenger Offers & Updates. Offers go to people who asked for them, and Meta charges your ad account. Ask people in the Social Inbox with "Ask to get offers". Updates are for orders and appointments and use a template that Meta approves.

SALES TRACKING:
Social Tools -> Sales Tracking tells Meta which chats became a sale, so ads find more buyers. Only the account owner can switch it on. Paid WhatsApp orders of customers who came from an ad are sent by themselves; for Messenger and Instagram press "Add a sale or lead" in the Social Inbox.

SOCIAL INSIGHTS:
See how your Facebook Pages and Instagram accounts are growing, and which posts worked best.

Go to Social Media -> Social Insights.

TELEGRAM INBOX AND BOT SETTINGS:
Answer your Telegram customers here.

To connect a bot, go to Telegram -> Bot Settings:
1. In Telegram, open @BotFather and create a bot. Its username must end in bot.
2. Copy the token that BotFather gives you and paste it here.
3. Set a welcome message and share your bot link or QR code.

The chats are under Telegram -> Telegram Inbox. Only the account owner can connect the bot.

TELEGRAM BROADCASTS:
Send one message to everyone who has started your Telegram bot.

Go to Telegram -> Telegram Broadcasts. You can save drafts, schedule a message and add buttons.

Telegram -> Broadcast Reports shows how many people got them, who replied and which ones worked best.

CREATE AD CAMPAIGN - META ADS:
Make and follow Facebook and Instagram ads.

Go to Meta Ads -> Create Ad Campaign and follow the steps: goal, places, people, budget and the ad. A new campaign is created paused, so nothing is spent until you turn it on.

Under Meta Ads -> Ad Campaigns you turn ads on or off and change the budget. Meta charges your own ad account, not your balance here.

AD PERFORMANCE AND AD TO SALE:
Meta Ads -> Ad Performance shows spend, reach, clicks and results of your ad account.

Meta Ads -> Ad to Sale shows which Facebook or Instagram ad brought each WhatsApp chat, lead and order.

AD BILLING & PAYMENTS:
Payment methods, spending and limits of your Meta ad accounts.

Go to Meta Ads -> Billing & Payments. You can set a spending limit that stops all ads after a certain amount.

LEAD ADS:
Leads are people who filled in your Facebook or Instagram lead form.

- Lead Ads -> Lead Submissions: everyone who filled in a form
- Lead Ads -> Lead Forms: your forms, and the pipeline stage their leads go to. You can also download leads that are already in Meta
- Lead Ads -> Lead Sync Settings: save new leads by themselves, add a tag, share them in the team, and send every new lead a WhatsApp message

TEAM REPORT:
See how many chats each person handles and how fast they answer.

Go to Team -> Team Report. Only WhatsApp replies from Live Chat are counted, not campaigns, workflows or the AI Agent.

ALERTS:
Choose what you want to be told about.

Go to Settings -> Alerts. You can get alerts for new messages, low balance, problems with your WhatsApp number or a template, and the end of your plan. They can also be sent to your WhatsApp.

PLAN AND RENEWAL:
See your plan, renew it, change it or turn auto-pay on or off.

Go to Settings -> Plan. If buying is turned off for your account, ask your admin. A coupon code can be typed in before you pay.

PASSWORD AND SECURITY:
Go to Settings -> Security to change your password, set the email address for a forgotten password, and turn on two-factor authentication (2FA) with an authenticator app. Keep the recovery codes in a safe place.

DELETE ACCOUNT:
To delete your own account, go to Settings -> Security -> Delete account and type your account name.

Campaigns, planned messages and auto-pay stop, and you are signed out. Your saved data is not erased at once. Contact support if you want all of it erased, or if you deleted the account by mistake.

A PAGE IS MISSING OR LOCKED:
If you can't open a page or don't see it in the menu, it is not part of your plan, or your admin has turned it off for you. Team members only see the pages that the main account allows. Please ask your admin.

HIDE THE ASSISTANT:
To hide the assistant icon, point at it with the mouse and click the small x. On a phone the x always shows. It comes back when you refresh the page. You can also drag the icon to another place.

QUICK SEARCH:
Press Ctrl + K anytime to open quick search and jump to any page in AllChat.

SUPPORT CONTACT:
If the assistant cannot answer a question, or the question needs account-specific information such as your current balance or the exact reason a message failed, contact AllChat support.

Support Email: hello@allchat.in

MENU STRUCTURE:
The sidebar menu is:

${categories.map((c) => `${c.title}: ${c.items.map((l) => l.name).join(", ")}`).join("\n\n")}

Overview, Integrations, Transactions and Settings
`;
