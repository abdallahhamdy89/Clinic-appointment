import i18n from '@/lib/i18n'

i18n.addResourceBundle('ar', 'translation', {
  whatsapp: {
    selectConversation: 'اختر محادثة لعرض الرسائل.',
    noMessages: 'لا توجد رسائل في هذه المحادثة بعد.',
    linkedAppointment: 'الموعد المرتبط',
    openAppointments: 'فتح المواعيد',
    unread: 'غير مقروءة',
    sent: 'تم إرسال الرسالة',
    backToList: 'كل المحادثات',
    sendHint: 'Ctrl+Enter للإرسال',
    sim: {
      controls: 'التحكم',
      phoneView: 'هاتف المريض',
      phone: 'رقم هاتف المريض',
      phonePlaceholder: '+201001234567',
      phoneHint: 'يُستخدم رقم المريض المرتبط بالموعد المختار، أو أدخل رقمًا يدويًا.',
      noneSelected: '— بدون موعد —',
      noAppointments: 'لا توجد مواعيد قادمة خلال 14 يومًا.',
      appointmentStatus: 'حالة الموعد',
      noConversation: 'لا توجد محادثة لهذا الرقم بعد. أرسل تذكيرًا أو رسالة لبدء المحاكاة.',
      reminderSent: 'تم إرسال التذكير',
      messageSent: 'تم استلام رسالة المريض',
      needPhone: 'اختر موعدًا أو أدخل رقم هاتف أولًا.',
      clinicSide: 'العيادة',
      patientSide: 'المريض',
    },
  },
}, true, true)

i18n.addResourceBundle('en', 'translation', {
  whatsapp: {
    selectConversation: 'Select a conversation to view messages.',
    noMessages: 'No messages in this conversation yet.',
    linkedAppointment: 'Linked appointment',
    openAppointments: 'Open appointments',
    unread: 'unread',
    sent: 'Message sent',
    backToList: 'All conversations',
    sendHint: 'Ctrl+Enter to send',
    sim: {
      controls: 'Controls',
      phoneView: 'Patient phone',
      phone: 'Patient phone number',
      phonePlaceholder: '+201001234567',
      phoneHint: 'Uses the phone of the selected appointment’s patient, or enter a number manually.',
      noneSelected: '— no appointment —',
      noAppointments: 'No upcoming appointments in the next 14 days.',
      appointmentStatus: 'Appointment status',
      noConversation: 'No conversation for this number yet. Send a reminder or a message to start.',
      reminderSent: 'Reminder sent',
      messageSent: 'Patient message received',
      needPhone: 'Select an appointment or enter a phone number first.',
      clinicSide: 'Clinic',
      patientSide: 'Patient',
    },
  },
}, true, true)
