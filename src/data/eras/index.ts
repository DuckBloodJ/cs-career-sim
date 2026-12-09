import type { EraYearConfig } from '../../types';
import era2014 from './2014.json';
import era2015 from './2015.json';
import era2016 from './2016.json';
import era2017 from './2017.json';
import era2018 from './2018.json';
import era2019 from './2019.json';
import era2020 from './2020.json';
import era2021 from './2021.json';
import era2022 from './2022.json';
import era2023 from './2023.json';
import era2024 from './2024.json';
import era2025 from './2025.json';
import era2026 from './2026.json';
import era2027 from './2027.json';

export const ERA_START_YEAR = 2014;
export const ERA_END_YEAR = 2027;

export const ERAS: readonly EraYearConfig[] = [
  era2014,
  era2015,
  era2016,
  era2017,
  era2018,
  era2019,
  era2020,
  era2021,
  era2022,
  era2023,
  era2024,
  era2025,
  era2026,
  era2027,
] as EraYearConfig[];

export const ERAS_BY_YEAR: ReadonlyMap<number, EraYearConfig> = new Map(
  ERAS.map((era) => [era.year, era]),
);

export function getEraByYear(year: number): EraYearConfig | undefined {
  return ERAS_BY_YEAR.get(year);
}
