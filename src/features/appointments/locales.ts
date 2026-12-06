import i18n from '@/lib/i18n'

i18n.addResourceBundle('ar', 'translation', {
  appointments: {
    rangeCustom: 'فترة مخصصة',
    resultsCount: '{{count}} موعد',
    sourceLabel: 'المصدر',
    searchPlaceholder: 'ابحث باسم المريض أو رقم الهاتف',
  },
}, true, true)

i18n.addResourceBundle('en', 'translation', {
  appointments: {
    rangeCustom: 'Custom range',
    resultsCount: '{{count}} appointments',
    sourceLabel: 'Source',
    searchPlaceholder: 'Search by patient name or phone',
  },
}, true, true)
