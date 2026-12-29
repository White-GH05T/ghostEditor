// Interface text. Pass options.lang ('en' or 'ar') and override any label with options.labels.
export const LANGS = {
  en: {
    toolbar: 'Formatting', editor: 'Text editor', placeholder: 'Start writing…',
    undo: 'Undo', redo: 'Redo', block: 'Text style',
    paragraph: 'Paragraph', h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', h4: 'Heading 4', blockquote: 'Quote', codeBlock: 'Code block',
    bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough', code: 'Inline code',
    subscript: 'Subscript', superscript: 'Superscript', color: 'Text colour', highlight: 'Highlight', none: 'None',
    link: 'Link', unlink: 'Remove link', image: 'Image', table: 'Table', hr: 'Divider',
    bulletList: 'Bulleted list', orderedList: 'Numbered list', indent: 'Indent', outdent: 'Outdent',
    align: 'Alignment', alignLeft: 'Align left', alignCenter: 'Center', alignRight: 'Align right', alignJustify: 'Justify',
    clear: 'Clear formatting', source: 'HTML source', fullscreen: 'Full screen', exitFullscreen: 'Exit full screen',
    url: 'Link address', newTab: 'Open in a new tab', apply: 'Apply', remove: 'Remove', cancel: 'Cancel', open: 'Open link',
    imageUpload: 'Upload image', imageUrl: 'Image address', altText: 'Alt text (describe the image)', insert: 'Insert',
    width: 'Width', original: 'Original', alignImage: 'Position',
    tableSize: (r, c) => `${r} × ${c} table`, rowAbove: 'Row above', rowBelow: 'Row below', colLeft: 'Column left', colRight: 'Column right',
    deleteRow: 'Delete row', deleteCol: 'Delete column', headerRow: 'Header row', deleteTable: 'Delete table',
    words: n => `${n} ${n === 1 ? 'word' : 'words'}`, chars: n => `${n} ${n === 1 ? 'character' : 'characters'}`,
    limit: (n, max) => `${n} / ${max}`,
    uploading: 'Uploading image…', uploadFailed: 'The image could not be uploaded.', tooLarge: max => `Images can be up to ${max}.`,
    imagesOff: 'Images are turned off in this editor.', badUrl: 'Use a link that starts with https://, http://, mailto: or tel:',
  },
  ar: {
    toolbar: 'التنسيق', editor: 'محرر النصوص', placeholder: 'ابدأ الكتابة…',
    undo: 'تراجع', redo: 'إعادة', block: 'نمط النص',
    paragraph: 'فقرة', h1: 'عنوان 1', h2: 'عنوان 2', h3: 'عنوان 3', h4: 'عنوان 4', blockquote: 'اقتباس', codeBlock: 'كتلة كود',
    bold: 'عريض', italic: 'مائل', underline: 'تسطير', strike: 'يتوسطه خط', code: 'كود',
    subscript: 'نص سفلي', superscript: 'نص علوي', color: 'لون النص', highlight: 'تظليل', none: 'بدون',
    link: 'رابط', unlink: 'إزالة الرابط', image: 'صورة', table: 'جدول', hr: 'فاصل',
    bulletList: 'قائمة نقطية', orderedList: 'قائمة مرقمة', indent: 'زيادة المسافة البادئة', outdent: 'إنقاص المسافة البادئة',
    align: 'المحاذاة', alignLeft: 'محاذاة لليسار', alignCenter: 'توسيط', alignRight: 'محاذاة لليمين', alignJustify: 'ضبط',
    clear: 'مسح التنسيق', source: 'مصدر HTML', fullscreen: 'ملء الشاشة', exitFullscreen: 'إنهاء ملء الشاشة',
    url: 'عنوان الرابط', newTab: 'فتح في علامة تبويب جديدة', apply: 'تطبيق', remove: 'إزالة', cancel: 'إلغاء', open: 'فتح الرابط',
    imageUpload: 'رفع صورة', imageUrl: 'عنوان الصورة', altText: 'نص بديل (صِف الصورة)', insert: 'إدراج',
    width: 'العرض', original: 'الأصلي', alignImage: 'الموضع',
    tableSize: (r, c) => `جدول ${r} × ${c}`, rowAbove: 'صف أعلى', rowBelow: 'صف أسفل', colLeft: 'عمود يسار', colRight: 'عمود يمين',
    deleteRow: 'حذف الصف', deleteCol: 'حذف العمود', headerRow: 'صف العناوين', deleteTable: 'حذف الجدول',
    words: n => `${n} كلمة`, chars: n => `${n} حرف`,
    limit: (n, max) => `${n} / ${max}`,
    uploading: 'جارٍ رفع الصورة…', uploadFailed: 'تعذّر رفع الصورة.', tooLarge: max => `الحد الأقصى لحجم الصورة ${max}.`,
    imagesOff: 'الصور غير مفعّلة في هذا المحرر.', badUrl: 'استخدم رابطًا يبدأ بـ https:// أو http:// أو mailto: أو tel:',
  },
};

export function labelsFor(lang = 'en', overrides = {}) {
  return { ...LANGS.en, ...(LANGS[lang] || {}), ...overrides };
}
