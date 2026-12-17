// Mantém o PC acordado (sem suspender nem hibernar por inatividade) enquanto um comando longo roda:
// produzir, revisão, finalizar, publicar... A tela pode apagar normalmente; só o sistema fica ligado.
// No Windows, um PowerShell auxiliar pede SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) e fica vivo
// enquanto o node estiver vivo: quando o comando termina (ou o node cai), o pedido some sozinho.
// Não impede o que a pessoa manda (fechar a tampa, botão de desligar, "Suspender" no menu) nem a bateria acabando.
import { spawn } from 'node:child_process';

export const COMANDOS_LONGOS = new Set(['produzir', 'transcrever', 'revisao', 'finalizar', 'publicar', 'tiktok', 'arquivar', 'imagens', 'render', 'render-remoto']);

export function scriptAcordado(pidDono) {
  return [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -Namespace Dd -Name Energia -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'",
    // 0x80000001 = ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    "if ([Dd.Energia]::SetThreadExecutionState([uint32]2147483649) -eq 0) { exit 3 }",
    "Write-Output 'acordado'",
    `while (Get-Process -Id ${Number(pidDono)} -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 20 }`,
  ].join('; ');
}

// Liga e devolve a função que desliga. Fora do Windows, sem PowerShell, ou num processo filho de um comando que já
// segura (DD_ACORDADO=1), não faz nada.
export function manterAcordado({ plataforma = process.platform, env = process.env, log = () => {} } = {}) {
  if (plataforma !== 'win32' || env.DD_ACORDADO === '1' || env.DD_SEM_ACORDADO === '1') return () => {};
  let p;
  try {
    p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', scriptAcordado(process.pid)],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  } catch { return () => {}; }
  p.on('error', () => log('(não consegui impedir a suspensão do PC; se ele dormir, rode o comando de novo: ele retoma)'));
  p.unref(); p.stdout?.unref?.();
  env.DD_ACORDADO = '1';                         // os processos filhos (envios em paralelo) não precisam de outro
  return () => { try { p.kill(); } catch { /* já saiu */ } delete env.DD_ACORDADO; };
}
