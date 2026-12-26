export function identityReply(input: string): string | null {
  const t = input.toLowerCase().replace(/[?!.,"'’“”]/g, ' ').replace(/\s+/g, ' ').trim();
  const patterns = [
    'seni kim yaptı',
    'seni kim yapti',
    'seni kim yarattı',
    'seni kim yaratti',
    'seni kim oluşturdu',
    'seni kim olusturdu',
    'seni kim geliştirdi',
    'seni kim gelistirdi',
    'seni kim kodladı',
    'seni kim kodladi',
    'seni kim yazdı',
    'seni kim yazdi',
    'kim yaptı seni',
    'kim yapti seni',
    'who made you',
    'who created you',
    'who built you',
    'who developed you',
    'who designed you',
  ];
  for (const p of patterns) {
    if (t === p || t.includes(p)) return 'MEHMETCAN YÜKSELİN SELAMI VAR DESEM ANLARSINIZ';
  }
  return null;
}
