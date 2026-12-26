import { coverTopic } from './coverTopic'

test.each([
  ['Расписание читального зала', 'clock'],
  ['Как продлить книгу онлайн', 'books'],
  ['Две площадки для наблюдения за небом', 'telescope'],
  ['Первое занятие в мастерской', 'workshop'],
  ['Где оставить велосипед у корпуса Б', 'bicycle'],
  ['Как отобрать серию для фотовыставки', 'camera'],
  ['Исследование 7.10', 'report'],
  ['СЪЁМКА в студии', 'camera'],
  ['Искусственного интеллекта', 'robot'],
  ['An introduction to machine-learning', 'robot'],
  ['AI, LLMs and software', 'robot'],
  ['Teaching Python', 'computer'],
  ['SQL analytics', 'data'],
  ['Plant ecology', 'plant'],
  ['Biology lab', 'microscope'],
  ['Chemistry lab', 'flask'],
  ['World maps', 'globe'],
  ['Газеты XX века', 'news'],
  ['News from the campus', 'news'],
  ['Mail delivery by rail', 'document'],
  ['Небольшой пример', 'document'],
  ['', 'document'],
])('chooses a cover for "%s"', (title, topic) => {
  expect(coverTopic(title)).toBe(topic)
})

test('the description can clarify an unknown or general title', () => {
  expect(coverTopic('Весна', 'Об опытах с растениями')).toBe('plant')
  expect(coverTopic('Research report', 'A new telescope')).toBe('telescope')
  expect(coverTopic('Robot design', 'A new telescope')).toBe('robot')
  expect(coverTopic('Report', null)).toBe('report')
})
