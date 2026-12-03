export const CATEGORIES = ["repair", "cleaning", "assembly", "it", "beauty", "other"] as const;
export type CategoryId = (typeof CATEGORIES)[number];

export type LocGroup = "chisinau" | "moldova";

export type Location = {
  id: string;
  group: LocGroup;
  ru: string;
  ro: string;
  en: string;
  it: string;
};

function C(id: string, ru: string, ro: string, en = ro, it = en): Location {
  return { id, group: "chisinau", ru, ro, en, it };
}

function M(id: string, ru: string, name: string, it = name): Location {
  return { id, group: "moldova", ru, ro: name, en: name, it };
}

export const LOCATIONS: Location[] = [
  C("c-chisinau", "Весь Кишинёв", "Tot Chișinăul", "All Chișinău", "Tutta Chișinău"),
  C("c-centru", "Центр", "Centru", "Centru", "Centro"),
  C("c-botanica", "Ботаника", "Botanica"),
  C("c-buiucani", "Буюканы", "Buiucani"),
  C("c-ciocana", "Чеканы", "Ciocana"),
  C("c-riscani", "Рышкановка", "Rîșcani"),
  C("c-telecentru", "Телецентр", "Telecentru", "Telecentru", "Telecentro"),
  C("c-durlesti", "Дурлешты", "Durlești"),
  C("c-codru", "Кодру", "Codru"),
  C("c-cricova", "Крикова", "Cricova"),
  C("c-stauceni", "Ставчены", "Stăuceni"),
  C("c-truseni", "Трушены", "Trușeni"),
  C("c-bubuieci", "Бубуечь", "Bubuieci"),
  C("c-singera", "Сынжера", "Sîngera"),
  C("c-vadul", "Вадул-луй-Водэ", "Vadul lui Vodă"),
  M("md-balti", "Бельцы", "Bălți"),
  M("md-bender", "Бендеры", "Bender"),
  M("md-tiraspol", "Тирасполь", "Tiraspol"),
  M("md-comrat", "Комрат", "Comrat"),
  M("md-anenii-noi", "Новые Анены", "Anenii Noi"),
  M("md-basarabeasca", "Бессарабка", "Basarabeasca"),
  M("md-briceni", "Бричаны", "Briceni"),
  M("md-cahul", "Кагул", "Cahul"),
  M("md-cantemir", "Кантемир", "Cantemir"),
  M("md-calarasi", "Калараш", "Călărași"),
  M("md-causeni", "Каушаны", "Căușeni"),
  M("md-cimislia", "Чимишлия", "Cimișlia"),
  M("md-criuleni", "Криулень", "Criuleni"),
  M("md-donduseni", "Дондюшаны", "Dondușeni"),
  M("md-drochia", "Дрокия", "Drochia"),
  M("md-dubasari", "Дубоссары", "Dubăsari"),
  M("md-edinet", "Единцы", "Edineț"),
  M("md-falesti", "Фалешты", "Fălești"),
  M("md-floresti", "Флорешты", "Florești"),
  M("md-glodeni", "Глодяны", "Glodeni"),
  M("md-hincesti", "Хынчешты", "Hîncești"),
  M("md-ialoveni", "Яловены", "Ialoveni"),
  M("md-leova", "Леова", "Leova"),
  M("md-nisporeni", "Ниспорены", "Nisporeni"),
  M("md-ocnita", "Окница", "Ocnița"),
  M("md-orhei", "Оргеев", "Orhei"),
  M("md-rezina", "Резина", "Rezina"),
  M("md-riscani", "Рышканы", "Rîșcani"),
  M("md-singerei", "Сынжерей", "Sîngerei"),
  M("md-soroca", "Сороки", "Soroca"),
  M("md-straseni", "Страшены", "Strășeni"),
  M("md-soldanesti", "Шолданешты", "Șoldănești"),
  M("md-stefan-voda", "Штефан-Водэ", "Ștefan Vodă"),
  M("md-taraclia", "Тараклия", "Taraclia"),
  M("md-telenesti", "Теленешты", "Telenești"),
  M("md-ungheni", "Унгены", "Ungheni"),
];

const byId = new Map(LOCATIONS.map((loc) => [loc.id, loc]));

export function getLocation(id: string): Location | undefined {
  return byId.get(id);
}

export function isCategory(id: string): id is CategoryId {
  return (CATEGORIES as readonly string[]).includes(id);
}

/** A master working across Chișinău receives every city task, and a citywide task reaches every Chișinău master. */
export function coversLocation(masterCityId: string, taskLocationId: string): boolean {
  if (!masterCityId || !taskLocationId) return false;
  if (masterCityId === taskLocationId) return true;
  const master = byId.get(masterCityId);
  const task = byId.get(taskLocationId);
  if (!master || !task || master.group !== "chisinau" || task.group !== "chisinau") return false;
  return master.id === "c-chisinau" || task.id === "c-chisinau";
}
