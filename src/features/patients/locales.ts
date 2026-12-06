import i18n from '@/lib/i18n'

i18n.addResourceBundle('ar', 'translation', {
  patients: {
    nameInvalid: 'الاسم يجب أن يكون بين 2 و120 حرفًا',
    emailInvalid: 'البريد الإلكتروني غير صحيح',
    egyptHint: 'الأرقام المصرية المحلية مثل 01001234567 تُحوَّل تلقائيًا إلى الصيغة الدولية.',
    saved: 'تم حفظ بيانات المريض',
    notFound: 'لم يتم العثور على المريض.',
    backToList: 'كل المرضى',
    totalVisits: 'إجمالي المواعيد',
    completedVisits: 'زيارات تمت',
    noShows: 'لم يحضر',
    noUpcoming: 'لا توجد مواعيد قادمة.',
    optedOut: 'بدون واتساب',
    whatsappOn: 'واتساب مفعّل',
    results: '{{count}} مريض',
    maxResults: 'تُعرض أول 200 نتيجة. ضيّق البحث لرؤية المزيد.',
  },
}, true, true)

i18n.addResourceBundle('en', 'translation', {
  patients: {
    nameInvalid: 'Name must be between 2 and 120 characters',
    emailInvalid: 'Invalid email address',
    egyptHint: 'Local Egyptian numbers like 01001234567 are converted to international format automatically.',
    saved: 'Patient saved',
    notFound: 'Patient not found.',
    backToList: 'All patients',
    totalVisits: 'Total appointments',
    completedVisits: 'Completed visits',
    noShows: 'No-shows',
    noUpcoming: 'No upcoming appointments.',
    optedOut: 'No WhatsApp',
    whatsappOn: 'WhatsApp on',
    results: '{{count}} patients',
    maxResults: 'Showing the first 200 results. Narrow your search to see more.',
  },
}, true, true)
