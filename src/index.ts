/**
 * What's on around you on the panel: concerts, theatre, dance and plans for
 * the coming days and this weekend, and the next dates of the artists you
 * follow, with a countdown and an alert when their tickets go on sale. From
 * the Basque Country's open agendas (Kulturklik, the tourism agenda) and the
 * Ayuntamiento de Murcia's, with no key, and Ticketmaster (anywhere, with a
 * free key of the user's).
 */
import { definePlugin } from '@kiosko/sdk';
import { artists } from './artists.ts';
import { L, LANGUAGES } from './i18n.ts';
import { HOSTS } from './providers/index.ts';
import { agendaSource } from './source.ts';
import { spotlight } from './spotlight.ts';
import { upcoming } from './upcoming.ts';
import { VERSION } from './version.ts';

export { artists } from './artists.ts';
export { agendaSource, SOURCE } from './source.ts';
export { spotlight } from './spotlight.ts';
export { upcoming } from './upcoming.ts';

export default definePlugin({
  id: 'events',
  name: L('Events', 'Eventos', 'Veranstaltungen', '活动', '活動'),
  version: VERSION,
  description: L(
    'What’s on around you: concerts, theatre, dance and plans for the coming days and this weekend, filtered by kind, venue, price and words; and the next dates of the artists you follow, with a countdown and an alert when they announce one near you or its tickets go on sale. From Kulturklik and the Basque tourism agenda (Basque Country and Navarre) and Murcia city council’s agenda (Murcia), with no key, and Ticketmaster (anywhere, with a free key).',
    'Lo que hay cerca de ti: conciertos, teatro, danza y planes de los próximos días y de este fin de semana, filtrados por tipo, sala, precio y palabras; y las próximas fechas de los artistas que sigues, con cuenta atrás y un aviso cuando anuncian una cerca o salen a la venta sus entradas. De Kulturklik y la agenda turística de Euskadi (Euskadi y Navarra) y de la agenda del Ayuntamiento de Murcia (Murcia), sin clave, y de Ticketmaster (en cualquier sitio, con una clave gratuita).',
    'Was in deiner Nähe los ist: Konzerte, Theater, Tanz und Ausflüge der nächsten Tage und dieses Wochenendes, gefiltert nach Art, Ort, Preis und Wörtern; und die nächsten Termine der Künstler, denen du folgst, mit Countdown und einem Hinweis, wenn sie einen in deiner Nähe ankündigen oder der Vorverkauf beginnt. Aus Kulturklik und dem baskischen Tourismuskalender (Baskenland und Navarra) und dem Veranstaltungskalender der Stadt Murcia (Murcia), ohne Schlüssel, und von Ticketmaster (überall, mit kostenlosem Schlüssel).',
    '你附近的活动：未来几天和本周末的音乐会、戏剧、舞蹈和其他活动，可按类型、场馆、价格和关键词筛选；还有你关注的艺人的下一场演出，附倒计时，并在他们宣布附近的新日期或开票时提醒你。数据来自 Kulturklik 和巴斯克旅游日历（巴斯克地区和纳瓦拉）、穆尔西亚市政府活动日历（穆尔西亚），均无需密钥，以及 Ticketmaster（各地，需免费密钥）。',
    '你附近的活動：未來幾天和本週末的音樂會、戲劇、舞蹈和其他活動，可依類型、場館、價格和關鍵字篩選；還有你關注的藝人的下一場演出，附倒數，並在他們宣布附近的新日期或開賣時提醒你。資料來自 Kulturklik 和巴斯克旅遊日曆（巴斯克地區和納瓦拉）、穆爾西亞市政府活動日曆（穆爾西亞），均無需金鑰，以及 Ticketmaster（各地，需免費金鑰）。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-events#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-events',
  icon: 'calendar-days',
  sdk: '^0.2.0',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  permissions: { network: HOSTS },
  resources: {
    memoryMb: 60,
    cpu: 'low',
    note: L(
      'Measured at 38 MB with its sample data; the spotlight’s pictures and a long agenda add some.',
      'Medido en 38 MB con sus datos de ejemplo; las imágenes del destacado y una agenda larga suman algo más.',
      'Mit Beispieldaten 38 MB gemessen; die Bilder des Rampenlichts und ein langer Kalender kommen hinzu.',
      '使用示例数据实测 38 MB；焦点活动的图片和较长的日程会再多占一些。',
      '使用範例資料實測 38 MB；焦點活動的圖片和較長的日程會再多佔一些。',
    ),
  },
  markets: {
    note: L(
      'Without a key, the Basque Country and Navarre (Kulturklik, Euskadi’s tourism agenda) and Murcia (its city council’s agenda); with a free Ticketmaster key, wherever Ticketmaster sells.',
      'Sin clave, Euskadi y Navarra (Kulturklik, la agenda turística de Euskadi) y Murcia (la agenda de su ayuntamiento); con una clave gratuita de Ticketmaster, donde venda Ticketmaster.',
      'Ohne Schlüssel das Baskenland und Navarra (Kulturklik, baskischer Tourismuskalender) und Murcia (der Veranstaltungskalender der Stadt); mit einem kostenlosen Ticketmaster-Schlüssel überall, wo Ticketmaster verkauft.',
      '无需密钥时覆盖巴斯克地区和纳瓦拉（Kulturklik、巴斯克旅游日历）以及穆尔西亚（市政府活动日历）；使用免费的 Ticketmaster 密钥后，覆盖 Ticketmaster 售票的所有地区。',
      '無需金鑰時涵蓋巴斯克地區和納瓦拉（Kulturklik、巴斯克旅遊日曆）以及穆爾西亞（市政府活動日曆）；使用免費的 Ticketmaster 金鑰後，涵蓋 Ticketmaster 售票的所有地區。',
    ),
  },
  widgets: [upcoming, artists, spotlight],
  sources: [agendaSource],
  templates: [
    {
      id: 'agenda',
      name: L('Agenda', 'Agenda', 'Veranstaltungskalender', '活动日程', '活動日程'),
      icon: 'calendar-days',
      // Wide: the spotlight, what's on (coming up, then this weekend) and your artists, side by side.
      wide: [
        { x: 0, y: 0, w: 0.3, h: 1, widgets: ['spotlight'], chrome: 'bare' },
        { x: 0.3, y: 0, w: 0.42, h: 1, widgets: [['upcoming', { when: 'soon' }], ['upcoming', { when: 'weekend' }]] },
        { x: 0.72, y: 0, w: 0.28, h: 1, widgets: ['artists'] },
      ],
      square: [
        { x: 0, y: 0, w: 1, h: 0.42, widgets: ['spotlight'], chrome: 'bare' },
        { x: 0, y: 0.42, w: 0.6, h: 0.58, widgets: [['upcoming', { when: 'soon' }], ['upcoming', { when: 'weekend' }]] },
        { x: 0.6, y: 0.42, w: 0.4, h: 0.58, widgets: ['artists'] },
      ],
      tall: [
        { x: 0, y: 0, w: 1, h: 0.3, widgets: ['spotlight'], chrome: 'bare' },
        { x: 0, y: 0.3, w: 1, h: 0.45, widgets: [['upcoming', { when: 'soon' }], ['upcoming', { when: 'weekend' }]] },
        { x: 0, y: 0.75, w: 1, h: 0.25, widgets: ['artists'] },
      ],
    },
  ],
});
