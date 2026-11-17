import fs from 'node:fs';
import path from 'node:path';
export function handleCustomInstructionUpdate(settings, data, file) {
  if (settings.kizzyPersona) {
    // Merge
    settings.kizzyPersona += '\n\n' + data;
  } else {
    settings.kizzyPersona = data;
  }
  fs.writeFileSync('/home/nola2027/Documents/kizzy/data/settings.json', JSON.stringify(settings,null,2));
  return {ok:true};
}
