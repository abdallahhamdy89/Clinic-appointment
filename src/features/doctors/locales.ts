import i18n from '@/lib/i18n'

i18n.addResourceBundle('ar', 'translation', {
  doctors: {
    nameRequired: 'اسم الطبيب مطلوب',
    minutesRange: 'مدة الكشف يجب أن تكون بين 5 و240 دقيقة',
    invalidWindow: 'وقت النهاية يجب أن يكون بعد وقت البداية',
    saved: 'تم حفظ بيانات الطبيب',
    presets: 'ألوان مقترحة',
    readOnly: 'يمكن لمدير العيادة فقط تعديل بيانات الأطباء.',
    removeWindow: 'حذف الفترة',
    emailInvalid: 'البريد الإلكتروني غير صحيح',
  },
}, true, true)

i18n.addResourceBundle('en', 'translation', {
  doctors: {
    nameRequired: 'Doctor name is required',
    minutesRange: 'Appointment length must be between 5 and 240 minutes',
    invalidWindow: 'End time must be after start time',
    saved: 'Doctor saved',
    presets: 'Suggested colours',
    readOnly: 'Only clinic admins can edit doctors.',
    removeWindow: 'Remove window',
    emailInvalid: 'Invalid email address',
  },
}, true, true)
