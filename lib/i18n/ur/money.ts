/** Urdu for customer statement (khata), part payments and payment receipts. */
export const money: Record<string, string> = {
  // Statement (khata)
  "Statement": "کھاتہ",
  "Statement (khata)": "کھاتہ (اسٹیٹمنٹ)",
  "Customer statement": "گاہک کا کھاتہ",
  "Could not load the statement": "کھاتہ نہیں کھل سکا",
  "Loading statement": "کھاتہ آ رہا ہے",
  "All time": "شروع سے اب تک",
  "Pick dates": "تاریخیں چنیں",
  "on {date}": "{date} کو",
  "{count} invoices": "{count} انوائس",
  "{count} payments": "{count} ادائیگیاں",
  "{from} to {to}": "{from} سے {to} تک",
  "Opening balance": "شروع کا بیلنس",
  "Closing balance": "آخری بیلنس",
  "Billed": "بل بنا",
  "Received": "وصول ہوا",
  "Balance": "بیلنس",
  "Payment {number}": "ادائیگی {number}",
  "due {date}": "آخری تاریخ {date}",
  "for {invoice}": "{invoice} کے لیے",
  "to receive": "لینا ہے",
  "advance": "ایڈوانس",
  "No invoices or payments in these dates.": "ان تاریخوں میں کوئی انوائس یا ادائیگی نہیں۔",
  "Unpaid invoices today": "آج تک کے باقی انوائس",
  "{count} days late": "{count} دن لیٹ",
  "Nothing unpaid. All invoices are paid.": "کچھ باقی نہیں۔ تمام انوائس ادا ہو چکے ہیں۔",
  "Amounts in PKR. The opening balance includes old unpaid money entered on the customer. Computer-made statement by {company}.":
    "رقم پاکستانی روپے میں۔ شروع کے بیلنس میں گاہک کے پرانے بقایا جات بھی شامل ہیں۔ {company} کا کمپیوٹر سے بنا کھاتہ۔",

  // Part payments
  "Part paid": "کچھ ادا ہوا",
  "Left to pay": "باقی رقم",
  "Receive payment": "رقم وصول کریں",
  "Record money received (full or part)": "وصول شدہ رقم درج کریں (پوری یا کچھ)",
  "Enter the amount received": "وصول شدہ رقم لکھیں",
  "Only {amount} is left to receive on this invoice": "اس انوائس پر صرف {amount} باقی ہے",
  "Invoice fully paid": "انوائس پوری ادا ہو گئی",
  "Part payment saved": "قسط محفوظ ہو گئی",
  "{amount} received · {left} left": "{amount} وصول · {left} باقی",
  "Payment from {customer}": "{customer} سے ادائیگی",
  "Invoice total": "انوائس کی کل رقم",
  "Already received": "پہلے وصول ہو چکا",
  "Amount received now (PKR)": "ابھی وصول رقم (روپے)",
  "Part payment: {left} will still be left": "قسط: {left} پھر بھی باقی رہے گا",
  "Full payment": "پوری ادائیگی",
  "Receive the full amount": "پوری رقم وصول کریں",
  "How was it paid?": "ادائیگی کیسے ہوئی؟",
  "Cash": "نقد",
  "Bank transfer": "بینک ٹرانسفر",
  "Cheque": "چیک",
  "Online (Easypaisa / JazzCash)": "آن لائن (ایزی پیسہ / جاز کیش)",
  "Cheque number": "چیک نمبر",
  "e.g. HBL": "مثلاً HBL",
  "e.g. PK00BANK0000000000000000": "مثلاً PK00BANK0000000000000000",
  "Note (optional)": "نوٹ (اختیاری)",
  "e.g. 2nd instalment, balance next week": "مثلاً دوسری قسط، باقی اگلے ہفتے",

  // Payments list on the invoice
  "Payments received": "وصول شدہ ادائیگیاں",
  "Could not load payments": "ادائیگیاں نہیں کھل سکیں",
  "Loading payments": "ادائیگیاں آ رہی ہیں",
  "No payment received yet.": "ابھی کوئی ادائیگی وصول نہیں ہوئی۔",
  "No details": "کوئی تفصیل نہیں",
  "Remove payment": "ادائیگی ہٹائیں",
  "Remove payment {number}?": "ادائیگی {number} ہٹائیں؟",
  "Do this only if the payment was entered by mistake. The invoice will show this money as not received.":
    "یہ صرف تب کریں جب ادائیگی غلطی سے درج ہوئی ہو۔ انوائس میں یہ رقم وصول نہ ہونے والی دکھائی دے گی۔",
  "Yes, remove": "ہاں، ہٹا دیں",
  "Payment removed": "ادائیگی ہٹا دی گئی",
  "Could not remove the payment": "ادائیگی نہیں ہٹ سکی",
  "{received} of {total} received · {left} left": "{total} میں سے {received} وصول · {left} باقی",

  // Payment receipt print
  "Receipt no.": "رسید نمبر",
  "How paid": "ادائیگی کا طریقہ",
  "Reference": "حوالہ",

  // Trip planning card
  "Loss": "نقصان",

  // Records pages (left over from earlier changes)
  "View {item}": "{item} دیکھیں",
  "Could not load more data": "مزید ڈیٹا نہیں آ سکا",
  "All entries loaded": "تمام اندراجات آ گئے",

  // Date range picker
  "Select dates": "تاریخیں چنیں",
  "Previous month": "پچھلا مہینہ",
  "Next month": "اگلا مہینہ",
  "Selected range": "چنی گئی مدت",
  "Apply range": "مدت لاگو کریں",

  // Archive (deleted records can be restored for 30 days)
  "It moves to the archive. You can restore it for 30 days.": "یہ آرکائیو میں چلا جائے گا۔ 30 دن تک واپس لایا جا سکتا ہے۔",
  "You can restore it from the archive for 30 days.": "30 دن تک آرکائیو سے واپس لایا جا سکتا ہے۔",
  "Undo": "واپس کریں",
  "Restored": "واپس آ گیا",
  "Restore failed": "واپس نہیں آ سکا",
};
