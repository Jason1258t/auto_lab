// Match words in order of specificity. Each rule has English and Russian
// forms. Word splitting keeps short names like AI out of "rail" and "mail".
const subjects = [
  ['telescope', /^(astronom\w*|telescopes?|stars?|planets?|spaceflight|cosmos|galax\w*|skies|sky|orbit\w*|universe|moon|solar)$/,
    /^(астроном.*|телескоп.*|звезд.*|планет.*|галактик.*|неб(?:о|а|е|у|ом|ес.*)|космо.*|вселенн.*|орбит.*|лун[аыеу])$/],
  ['camera', /^(photo\w*|cameras?|cinema|films?)$/,
    /^(фото.*|камер[аыуеой]+|кино.*|кадр.*|съемк.*)$/],
  ['bicycle', /^(bikes?|bicycl\w*|cycli\w*)$/,
    /^(велосипед.*|велопарк.*|велодор.*|велоспорт.*)$/],
  ['robot', /^(ai|llms?|gpt\w*|chatgpt|robot\w*|neural|chatbots?|ollama)$/,
    /^(ии|нейро.*|робот.*|чатбот.*|оллама|трансформер.*)$/],
  ['computer', /^(computers?|programming|cod(?:e|ing)|software|python|javascript|typescript|react|rust|linux|algorithms?|api|computing)$/,
    /^(компьютер.*|программир.*|код[ауеы]?|алгоритм.*|разработк.*|ноутбук.*|приложени.*)$/],
  ['data', /^(sql|postgres\w*|databases?|data|datasets?|statistics|analytics|charts?|graphs?)$/,
    /^(данны[ехм]|статистик.*|график[аиу]?|диаграмм.*|аналитик.*|субд)$/],
  ['plant', /^(plants?|forests?|trees?|gardens?|agricult\w*|ecolog\w*|botan\w*|climate)$/,
    /^(растени.*|деревь.*|дерево|лес[ауе]?|сад[ауе]?|эколог.*|ботаник.*|климат.*)$/],
  ['microscope', /^(biolog\w*|medical|medicin\w*|health|cells?|genetic\w*|microscop\w*|dna)$/,
    /^(биолог.*|медицин.*|клетк.*|здоров.*|микроскоп.*|днк|генетик.*)$/],
  ['flask', /^(chemi\w*|molecules?|experiments?|lab(?:s|orator\w*)?|reagents?)$/,
    /^(хими.*|молекул.*|реактив.*|эксперимент.*|лаборатор.*)$/],
  ['globe', /^(earth|geograph\w*|world|globe|maps?|oceans?|travel\w*|continents?)$/,
    /^(географ.*|океан.*|континент.*|путешеств.*|карт[аыуе]|земл[яиею])$/],
  ['workshop', /^(workshops?|makerspaces?|crafts?|woodwork\w*|wrenches)$/,
    /^(мастерск.*|ремонт.*|столяр.*|станк.*)$/],
  ['clock', /^(schedules?|timetables?|hours|calendars?|deadlines?)$/,
    /^(расписани.*|календар.*|дедлайн.*)$/],
  ['news', /^(news\w*|press|journalis\w*|headlines?|media)$/,
    /^(газет.*|новост.*|журналист.*|пресс[аыеу]|сми|дайджест.*)$/],
  ['books', /^(books?|library|libraries|read(?:ing|ers?)?|literature|study|students?)$/,
    /^(книг.*|библиотек.*|чтен.*|читальн.*|литератур.*|учебник.*|студент.*)$/],
  ['report', /^(research|papers?|reports?|reviews?)$/,
    /^(исследован.*|обзор.*|отчет.*|источник.*)$/],
] as const

export type CoverTopic = (typeof subjects)[number][0] | 'document'

function detect(text: string): CoverTopic | undefined {
  const words = text.toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu) ?? []
  const phrase = words.join(' ')
  if (/\bouter space\b/.test(phrase)) return 'telescope'
  if (/\b(machine learning|artificial intelligence)\b|искусственн\p{L}* интеллект|машинн\p{L}* обучени/u.test(phrase))
    return 'robot'
  return subjects.find(([, en, ru]) => words.some((word) => en.test(word) || ru.test(word)))?.[0]
}

// Let a specific description refine a generic title like "Research report".
export function coverTopic(title: string, description?: string | null): CoverTopic {
  const topic = detect(title)
  if (topic && topic !== 'report') return topic
  return (description && detect(description)) || topic || 'document'
}
