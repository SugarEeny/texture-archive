import type { MasterCsvRef } from '@/types/masterCsv';

/** 「名前 (ID 12)」。ID だけでは何を指すのか読めないので、必ず名前と並べる */
export function MasterCsvNamedId({ id, name }: MasterCsvRef) {
  return (
    <>
      {name} <span className='whitespace-nowrap text-muted-foreground'>(ID {id})</span>
    </>
  );
}
