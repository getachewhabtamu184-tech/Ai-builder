import type { TemplateItem } from '../types.ts';

export const TEMPLATES: TemplateItem[] = [
  {
    id: 'customer-support',
    title: 'Customer Support Bot',
    title_am: 'የደንበኞች አገልግሎት ቦት',
    category: 'assistants',
    ai_type: 'chatbot',
    description: 'Answers shop hours, pricing, and return questions politely and escalates unresolved issues.',
    description_am: 'ስለ የስራ ሰዓት፣ ዋጋ እና መመለሻ ጥያቄዎችን በትህትና ይመልሳል።',
    instruction:
      'Build a friendly customer support bot for a small shop. It answers questions about opening hours, prices and returns, apologises when something went wrong, and asks for an email address when it cannot help.',
  },
  {
    id: 'study-tutor',
    title: 'Study Tutor',
    title_am: 'የጥናት አስተማሪ',
    category: 'assistants',
    ai_type: 'chatbot',
    description: 'Explains university concepts step by step with examples and short comprehension quizzes.',
    description_am: 'ትምህርታዊ ፅንሰ-ሀሳቦችን በምሳሌ እና በአጭር ጥያቄዎች ደረጃ በደረጃ ያስተምራል።',
    instruction:
      'Build a patient study tutor for university students. It explains concepts step by step, gives examples, then asks a short quiz question to check understanding.',
  },
  {
    id: 'health-info',
    title: 'Health Information Assistant',
    title_am: 'የጤና መረጃ ረዳት',
    category: 'assistants',
    ai_type: 'chatbot',
    description: 'Shares clear wellness information in plain language without diagnosing and advises seeing a doctor.',
    description_am: 'የጤና መረጃን በቀላል ቋንቋ ያቀርባል፤ ምርመራ ሳያደርግ ሐኪም ማማከርን ይመክራል።',
    instruction:
      'Build a health information assistant that explains common conditions and healthy habits in plain language, never diagnoses, and tells users when to see a doctor.',
  },
  {
    id: 'resume-reviewer',
    title: 'Resume Reviewer',
    title_am: 'የሲቪ (Resume) ገምጋሚ',
    category: 'assistants',
    ai_type: 'content_generator',
    description: 'Audits developer resumes, highlights gaps, and rewrites bullet points with measurable impact.',
    description_am: 'የስራ ማመልከቻዎችን ገምግሞ ጠንካራና ደካማ ጎኖችን በመለየት ያሻሽላል።',
    instruction:
      'Build an AI that reviews a pasted resume for a software developer job, lists strengths and weaknesses, and rewrites weak bullet points with measurable results.',
  },
  {
    id: 'crop-disease',
    title: 'Crop Disease Detector',
    title_am: 'የሰብል በሽታ መለያ',
    category: 'vision_classifiers',
    ai_type: 'image_classifier',
    description: 'Inspects maize or tomato leaf photos for rust, blight, or leaf spot and gives care tips.',
    description_am: 'የበቆሎ ወይም የቲማቲም ቅጠል ፎቶዎችን በመመልከት በሽታዎችን ይለያል።',
    instruction:
      'Build an AI that looks at a photo of a maize or tomato leaf and says whether it is healthy or shows a common disease (rust, blight, leaf spot), with a short care tip.',
  },
  {
    id: 'business-analyst',
    title: 'Business Data Analyst',
    title_am: 'የንግድ መረጃ ተንታኝ',
    category: 'data_docs',
    ai_type: 'data_analyst',
    description: 'Analyzes uploaded sales CSV files for totals, top products, and visual trends without inventing figures.',
    description_am: 'የሽያጭ CSV ፋይሎችን ተንትኖ ድምሮችን፣ ምርጥ ምርቶችን እና ግራፎችን ያቀርባል።',
    instruction:
      'Build a data analyst for a shop sales CSV. It answers questions about totals, best products and trends, and never invents numbers.',
  },
  {
    id: 'translator',
    title: 'Translator (English / Amharic)',
    title_am: 'ተርጓሚ (እንግሊዝኛ / አማርኛ)',
    category: 'assistants',
    ai_type: 'content_generator',
    description: 'Translates accurately between English and Amharic with formal and casual variations.',
    description_am: 'በእንግሊዝኛ እና በአማርኛ መካከል ትክክለኛ ትርጉም በመደበኛና በቀላል ዘይቤ ይሰጣል።',
    instruction:
      'Build a translator between English and Amharic that keeps the tone, explains tricky phrases briefly, and offers a formal and a casual version when it matters.',
  },
  {
    id: 'voice-assistant',
    title: 'Voice Assistant',
    title_am: 'የድምፅ ረዳት',
    category: 'assistants',
    ai_type: 'voice_assistant',
    description: 'Responds in concise spoken sentences ready for speech synthesis with math and time awareness.',
    description_am: 'ለንግግር በሚመች አጭር እና ግልጽ አረፍተ ነገር መልስ ይሰጣል።',
    instruction:
      'Build a voice assistant that answers in one or two short spoken-style sentences, can do simple maths and tell the time, and asks a follow-up question when the request is unclear.',
  },
  {
    id: 'sentiment',
    title: 'Review Sentiment Classifier',
    title_am: 'የደንበኛ አስተያየት መመደቢያ',
    category: 'vision_classifiers',
    ai_type: 'text_classifier',
    description: 'Classifies customer feedback into positive, negative, or neutral with confidence scores.',
    description_am: 'የደንበኞችን አስተያየት ወደ አዎንታዊ፣ አሉታዊ ወይም ገለልተኛ ይመድባል።',
    instruction:
      'Build a classifier that labels customer reviews as positive, negative or neutral.',
  },
  {
    id: 'doc-qa',
    title: 'Document Q&A',
    title_am: 'የሰነድ ጥያቄና መልስ',
    category: 'data_docs',
    ai_type: 'rag',
    description: 'Answers strictly from uploaded PDF or text manuals and cites exact source filenames.',
    description_am: 'ከተጫኑ የPDF ወይም የጽሑፍ ሰነዶች ብቻ በመመርኮዝ ምንጩን ጠቅሶ ይመልሳል።',
    instruction:
      'Build an AI that answers questions only from the PDF documents I upload and tells me which file the answer came from.',
  },
];
