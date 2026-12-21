/* Extra UI languages (top spoken languages in Australia). Loaded before app.js.
   Only the core navigation / task-assignment / role strings are translated here; any key
   not listed falls back to English (fallbackLng:'en'), so nothing ever renders blank. */
(function(){
  var KEYS=['nav.calendar','nav.timetable','nav.daily','nav.tasks','nav.assign','nav.perf','nav.settings',
    'common.save','common.cancel','common.delete','common.edit','common.close','common.add','common.all','common.today',
    'assign.ai.title','assign.ai.goal','assign.ai.from','assign.ai.to','assign.ai.members','assign.ai.position',
    'assign.ai.run','assign.ai.running','assign.ai.result','assign.ai.create','assign.ai.createSel','assign.ai.discard',
    'assign.ai.col.emp','assign.ai.col.pos','assign.ai.col.title','assign.ai.col.content','assign.ai.col.due','assign.ai.col.use',
    'assign.ai.posPick','assign.ai.created','assign.ai.none',
    'team.admin','team.devLead','team.devSenior','team.devJunior','team.sales','team.marketing','team.design','team.ops','team.cs','team.accounting','team.pm',
    'settings.emp.teamPick','settings.emp.col.role'];
  var L={
  zh:{label:'普通话 (Mandarin)',badge:'ZH',v:['工作日历','工作时间表','日报','任务记录','任务分配','绩效指数','设置',
    '保存','取消','删除','编辑','关闭','添加','全部','今天',
    '🧠 工作整体说明 (Gemini Pro)','工作整体说明','开始','结束','负责人','每位负责人的职位',
    '🤖 用 Gemini Pro 生成任务','Gemini Pro 正在撰写任务…','推荐任务 · {{n}}','✅ 创建这些任务','✅ 创建所选 {{n}} 项任务','放弃',
    '员工','职位','任务名称','任务内容','截止','是否创建',
    '— 选择职位 —','已根据 Gemini 推荐创建 {{n}} 项任务。','暂无推荐。',
    '管理员','开发（组长）','开发（高级）','开发（初级）','销售','市场','设计','运营','客户支持','财务','项目经理','— 选择团队 —','角色']},
  ar:{label:'العربية (Arabic)',badge:'AR',rtl:1,v:['تقويم العمل','جدول العمل','التقرير اليومي','سجل المهام','إسناد المهام','مؤشر الأداء','الإعدادات',
    'حفظ','إلغاء','حذف','تعديل','إغلاق','إضافة','الكل','اليوم',
    '🧠 الوصف الكامل للعمل (Gemini Pro)','الوصف الكامل للعمل','البداية','النهاية','المكلّفون','وظيفة كل مكلّف',
    '🤖 إنشاء المهام بواسطة Gemini Pro','يكتب Gemini Pro المهام…','المهام المقترحة · {{n}}','✅ إنشاء هذه المهام','✅ إنشاء {{n}} مهمة محددة','تجاهل',
    'الموظف','الوظيفة','اسم المهمة','محتوى المهمة','الموعد النهائي','إنشاء؟',
    '— اختر الوظيفة —','تم إنشاء {{n}} مهمة من اقتراح Gemini.','لا توجد اقتراحات بعد.',
    'مسؤول','مطوّر (قائد فريق)','مطوّر (أول)','مطوّر (مبتدئ)','مبيعات','تسويق','تصميم','عمليات','دعم العملاء','محاسبة','مدير مشروع','— اختر الفريق —','الدور']},
  yue:{label:'廣東話 (Cantonese)',badge:'YUE',v:['工作日曆','工作時間表','每日報告','任務記錄','任務分配','績效指數','設定',
    '儲存','取消','刪除','編輯','關閉','新增','全部','今日',
    '🧠 工作整體說明 (Gemini Pro)','工作整體說明','開始','結束','負責人','每位負責人嘅職位',
    '🤖 用 Gemini Pro 生成任務','Gemini Pro 寫緊任務…','建議任務 · {{n}}','✅ 建立呢啲任務','✅ 建立已選嘅 {{n}} 項任務','放棄',
    '員工','職位','任務名稱','任務內容','到期日','建立？',
    '— 揀職位 —','已根據 Gemini 建議建立 {{n}} 項任務。','暫時未有建議。',
    '管理員','開發（組長）','開發（高級）','開發（初級）','銷售','市場推廣','設計','營運','客戶支援','會計','項目經理','— 揀團隊 —','角色']},
  pa:{label:'ਪੰਜਾਬੀ (Punjabi)',badge:'PA',v:['ਕੰਮ ਕੈਲੰਡਰ','ਕੰਮ ਸਮਾਂ-ਸਾਰਣੀ','ਰੋਜ਼ਾਨਾ ਰਿਪੋਰਟ','ਕੰਮ ਦਾ ਇਤਿਹਾਸ','ਕੰਮ ਸੌਂਪਣਾ','ਕਾਰਗੁਜ਼ਾਰੀ ਸੂਚਕ','ਸੈਟਿੰਗਾਂ',
    'ਸੰਭਾਲੋ','ਰੱਦ ਕਰੋ','ਹਟਾਓ','ਸੋਧੋ','ਬੰਦ ਕਰੋ','ਜੋੜੋ','ਸਭ','ਅੱਜ',
    '🧠 ਕੰਮ ਦਾ ਪੂਰਾ ਵੇਰਵਾ (Gemini Pro)','ਕੰਮ ਦਾ ਪੂਰਾ ਵੇਰਵਾ','ਸ਼ੁਰੂ','ਅੰਤ','ਜ਼ਿੰਮੇਵਾਰ ਕਰਮਚਾਰੀ','ਹਰੇਕ ਦਾ ਅਹੁਦਾ',
    '🤖 Gemini Pro ਨਾਲ ਕੰਮ ਬਣਾਓ','Gemini Pro ਕੰਮ ਲਿਖ ਰਿਹਾ ਹੈ…','ਸੁਝਾਏ ਕੰਮ · {{n}}','✅ ਇਹ ਕੰਮ ਬਣਾਓ','✅ ਚੁਣੇ ਹੋਏ {{n}} ਕੰਮ ਬਣਾਓ','ਛੱਡੋ',
    'ਕਰਮਚਾਰੀ','ਅਹੁਦਾ','ਕੰਮ ਦਾ ਨਾਂ','ਕੰਮ ਦੀ ਸਮੱਗਰੀ','ਆਖ਼ਰੀ ਮਿਤੀ','ਬਣਾਉਣਾ?',
    '— ਅਹੁਦਾ ਚੁਣੋ —','Gemini ਦੇ ਸੁਝਾਅ ਤੋਂ {{n}} ਕੰਮ ਬਣਾਏ ਗਏ।','ਹਾਲੇ ਕੋਈ ਸੁਝਾਅ ਨਹੀਂ।',
    'ਐਡਮਿਨ','ਡਿਵੈਲਪਰ (ਟੀਮ ਲੀਡਰ)','ਡਿਵੈਲਪਰ (ਸੀਨੀਅਰ)','ਡਿਵੈਲਪਰ (ਜੂਨੀਅਰ)','ਸੇਲਜ਼','ਮਾਰਕੀਟਿੰਗ','ਡਿਜ਼ਾਈਨ','ਓਪਰੇਸ਼ਨ','ਗਾਹਕ ਸਹਾਇਤਾ','ਲੇਖਾ','ਪ੍ਰੋਜੈਕਟ ਮੈਨੇਜਰ','— ਟੀਮ ਚੁਣੋ —','ਭੂਮਿਕਾ']},
  el:{label:'Ελληνικά (Greek)',badge:'EL',v:['Ημερολόγιο εργασιών','Πρόγραμμα εργασίας','Ημερήσια αναφορά','Ιστορικό εργασιών','Ανάθεση εργασιών','Δείκτης απόδοσης','Ρυθμίσεις',
    'Αποθήκευση','Ακύρωση','Διαγραφή','Επεξεργασία','Κλείσιμο','Προσθήκη','Όλα','Σήμερα',
    '🧠 Πλήρης περιγραφή εργασίας (Gemini Pro)','Συνολική περιγραφή της εργασίας','Έναρξη','Λήξη','Υπεύθυνοι','Θέση κάθε υπευθύνου',
    '🤖 Δημιουργία εργασιών με Gemini Pro','Το Gemini Pro γράφει τις εργασίες…','Προτεινόμενες εργασίες · {{n}}','✅ Δημιουργία αυτών των εργασιών','✅ Δημιουργία {{n}} επιλεγμένων εργασιών','Απόρριψη',
    'Υπάλληλος','Θέση','Όνομα εργασίας','Περιεχόμενο εργασίας','Προθεσμία','Δημιουργία;',
    '— Επιλογή θέσης —','Δημιουργήθηκαν {{n}} εργασίες από την πρόταση του Gemini.','Δεν υπάρχει ακόμη πρόταση.',
    'Διαχειριστής','Προγραμματιστής (Αρχηγός ομάδας)','Προγραμματιστής (Senior)','Προγραμματιστής (Junior)','Πωλήσεις','Μάρκετινγκ','Σχεδιασμός','Λειτουργίες','Εξυπηρέτηση πελατών','Λογιστήριο','Υπεύθυνος έργου','— Επιλογή ομάδας —','Ρόλος']},
  it:{label:'Italiano (Italian)',badge:'IT',v:['Calendario attività','Orario di lavoro','Rapporto giornaliero','Storico attività','Assegnazione attività','Indice di prestazione','Impostazioni',
    'Salva','Annulla','Elimina','Modifica','Chiudi','Aggiungi','Tutti','Oggi',
    '🧠 Descrizione completa del lavoro (Gemini Pro)','Descrizione generale del lavoro','Inizio','Fine','Assegnatari','Ruolo di ciascun assegnatario',
    '🤖 Genera attività con Gemini Pro','Gemini Pro sta scrivendo le attività…','Attività suggerite · {{n}}','✅ Crea queste attività','✅ Crea {{n}} attività selezionate','Scarta',
    'Dipendente','Ruolo','Nome attività','Contenuto attività','Scadenza','Creare?',
    '— Seleziona ruolo —','Create {{n}} attività dal suggerimento di Gemini.','Nessun suggerimento.',
    'Amministratore','Sviluppatore (Team leader)','Sviluppatore (Senior)','Sviluppatore (Junior)','Vendite','Marketing','Design','Operazioni','Assistenza clienti','Contabilità','Project manager','— Seleziona team —','Ruolo']},
  hi:{label:'हिन्दी (Hindi)',badge:'HI',v:['कार्य कैलेंडर','कार्य समय-सारणी','दैनिक रिपोर्ट','कार्य इतिहास','कार्य सौंपना','प्रदर्शन सूचकांक','सेटिंग्स',
    'सहेजें','रद्द करें','हटाएं','संपादित करें','बंद करें','जोड़ें','सभी','आज',
    '🧠 कार्य का पूरा विवरण (Gemini Pro)','कार्य का समग्र विवरण','आरंभ','समाप्ति','जिम्मेदार कर्मचारी','प्रत्येक का पद',
    '🤖 Gemini Pro से कार्य बनाएं','Gemini Pro कार्य लिख रहा है…','सुझाए गए कार्य · {{n}}','✅ ये कार्य बनाएं','✅ चुने हुए {{n}} कार्य बनाएं','छोड़ें',
    'कर्मचारी','पद','कार्य का नाम','कार्य की सामग्री','अंतिम तिथि','बनाएं?',
    '— पद चुनें —','Gemini के सुझाव से {{n}} कार्य बनाए गए।','अभी कोई सुझाव नहीं।',
    'एडमिन','डेवलपर (टीम लीडर)','डेवलपर (सीनियर)','डेवलपर (जूनियर)','सेल्स','मार्केटिंग','डिज़ाइन','संचालन','ग्राहक सहायता','लेखा','प्रोजेक्ट मैनेजर','— टीम चुनें —','भूमिका']},
  tl:{label:'Tagalog',badge:'TL',v:['Kalendaryo ng Trabaho','Iskedyul ng Trabaho','Pang-araw-araw na Ulat','Kasaysayan ng Gawain','Pag-aatas ng Gawain','Indeks ng Performance','Mga Setting',
    'I-save','Kanselahin','Burahin','I-edit','Isara','Magdagdag','Lahat','Ngayon',
    '🧠 Buong paglalarawan ng trabaho (Gemini Pro)','Pangkalahatang paglalarawan ng trabaho','Simula','Katapusan','Mga itatalaga','Posisyon ng bawat itatalaga',
    '🤖 Gumawa ng mga gawain gamit ang Gemini Pro','Isinusulat ng Gemini Pro ang mga gawain…','Mga iminumungkahing gawain · {{n}}','✅ Gawin ang mga gawaing ito','✅ Gawin ang {{n}} napiling gawain','Itapon',
    'Empleyado','Posisyon','Pangalan ng gawain','Nilalaman ng gawain','Takdang petsa','Gagawin?',
    '— Pumili ng posisyon —','Nagawa ang {{n}} gawain mula sa mungkahi ng Gemini.','Wala pang mungkahi.',
    'Admin','Developer (Team leader)','Developer (Senior)','Developer (Junior)','Sales','Marketing','Disenyo','Operasyon','Suporta sa Customer','Accounting','Project Manager','— Pumili ng team —','Tungkulin']}
  };
  var out={};
  Object.keys(L).forEach(function(c){
    var tr={}; KEYS.forEach(function(k,i){ tr[k]=L[c].v[i]; });
    out[c]={label:L[c].label,badge:L[c].badge,rtl:!!L[c].rtl,tr:tr};
  });
  window.I18N_EXTRA=out;
})();
