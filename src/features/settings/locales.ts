import i18n from '@/lib/i18n'

i18n.addResourceBundle('ar', 'translation', {
  settings: {
    readOnly: 'يمكن للمالك أو المدير فقط تعديل هذه الإعدادات.',
    planName: 'الخطة',
    subscriptionStatus: 'حالة الاشتراك',
    subscription: { trial: 'فترة تجريبية', active: 'نشط', past_due: 'متأخر السداد', cancelled: 'ملغي' },
    opensAt: 'يفتح',
    closesAt: 'يغلق',
    day: 'اليوم',
    saveToken: 'حفظ الرمز',
    tokenSaved: 'تم حفظ رمز الوصول',
    tokenPlaceholder: 'الصق رمز الوصول هنا',
    deactivate: 'إيقاف',
    memberDeactivated: 'تم إيقاف العضو',
    noMembers: 'لا يوجد أعضاء بعد.',
    member: 'العضو',
    unlimited: 'غير محدود',
    feature: { whatsapp: 'تذكيرات واتساب', ai_replies: 'ردود بالذكاء الاصطناعي', calendar_week: 'عرض الأسبوع في التقويم' },
    locale: { ar: 'العربية', en: 'English' },
    invalidHours: 'تحقق من أوقات الفتح والإغلاق: وقت الإغلاق يجب أن يكون بعد وقت الفتح.',
    invalidReminderHours: 'أدخل أرقامًا صحيحة موجبة مفصولة بفاصلة.',
  },
}, true, true)

i18n.addResourceBundle('en', 'translation', {
  settings: {
    readOnly: 'Only the owner or an admin can change these settings.',
    planName: 'Plan',
    subscriptionStatus: 'Subscription status',
    subscription: { trial: 'Trial', active: 'Active', past_due: 'Past due', cancelled: 'Cancelled' },
    opensAt: 'Opens',
    closesAt: 'Closes',
    day: 'Day',
    saveToken: 'Save token',
    tokenSaved: 'Access token saved',
    tokenPlaceholder: 'Paste the access token here',
    deactivate: 'Deactivate',
    memberDeactivated: 'Member deactivated',
    noMembers: 'No members yet.',
    member: 'Member',
    unlimited: 'Unlimited',
    feature: { whatsapp: 'WhatsApp reminders', ai_replies: 'AI replies', calendar_week: 'Week view in calendar' },
    locale: { ar: 'Arabic', en: 'English' },
    invalidHours: 'Check opening and closing times: closing must be after opening.',
    invalidReminderHours: 'Enter positive whole numbers separated by commas.',
  },
}, true, true)
