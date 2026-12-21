import { useState } from 'react';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import { LG_TV_PROFILE } from '../data/defaults';
import type { WebOsAppConfig } from '../types/webos';
import { getIpkFilename, sanitizeAppId } from '../utils/webosTemplates';

interface InstallGuideProps {
  config: WebOsAppConfig;
  onDownloadIpk: () => void;
  isBuilding: boolean;
}

function CommandBlock({ label, command }: { label: string; command: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="rounded-lg border border-white/10 bg-[#0B0D11] overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/8 px-3.5 py-2">
        <span className="text-xs text-[#9BA3B4]">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D6DBE4] hover:text-white cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#31B272]" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto px-3.5 py-3 font-mono text-xs text-[#E5E9F0]">
        <code>{command}</code>
      </pre>
    </div>
  );
}

export function InstallGuide({ config, onDownloadIpk, isBuilding }: InstallGuideProps) {
  const [tvIp, setTvIp] = useState('192.168.1.50');
  const appId = sanitizeAppId(config.id);
  const ipkName = getIpkFilename(config);
  const cleanIp = tvIp.trim() || '192.168.1.50';

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs text-[#9BA3B4]">
            <span>{LG_TV_PROFILE.brand} {LG_TV_PROFILE.model}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span className="tabular-nums">Firmware {LG_TV_PROFILE.firmware}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span>{LG_TV_PROFILE.boardType}</span>
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Install on Your LG TV
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A8B0C0]">
            Follow these steps to get Toffee running on your {LG_TV_PROFILE.model} running {LG_TV_PROFILE.webOsVersion} (SDK {LG_TV_PROFILE.sdkVersion}).
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadIpk}
          disabled={isBuilding}
          className="inline-flex items-center gap-2 rounded-md bg-[#F26422] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[#FF7535] disabled:opacity-60 cursor-pointer"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{isBuilding ? 'Packaging...' : 'Download .IPK'}</span>
        </button>
      </div>

      {/* Method 1 */}
      <section className="border-t border-white/10 py-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-display text-lg font-semibold text-white">
              01. Official LG Content Store
            </h2>
            <p className="mt-1.5 text-sm text-[#9BA3B4]">Try this first before sideloading.</p>
          </div>
          <div className="md:col-span-8 space-y-3 text-sm leading-relaxed text-[#C8CFDC]">
            <p>
              Toffee officially lists Smart TV support for LG webOS in eligible regions (such as Bangladesh). Because your product code is <code className="font-mono text-white">{LG_TV_PROFILE.productCode}</code>, availability depends on your LG Services Country setting.
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-[#B8C0CF]">
              <li>Press the Home button on your LG remote and open <strong className="text-white">LG Content Store</strong>.</li>
              <li>Search for <strong className="text-white">Toffee</strong>.</li>
              <li>If it appears, install it directly for the smoothest official DRM and remote experience.</li>
            </ol>
            <p className="pt-1 text-xs text-[#8D96A8]">
              If Toffee is not listed for your TV region or firmware, continue to Method 02 below.
            </p>
          </div>
        </div>
      </section>

      {/* Method 2 */}
      <section className="border-t border-white/10 py-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-display text-lg font-semibold text-white">
              02. Sideload .IPK (GUI App)
            </h2>
            <p className="mt-1.5 text-sm text-[#9BA3B4]">Recommended — no command line required.</p>
          </div>
          <div className="md:col-span-8 space-y-3 text-sm leading-relaxed text-[#C8CFDC]">
            <ol className="list-decimal space-y-2.5 pl-5 text-[#B8C0CF]">
              <li>On your LG {LG_TV_PROFILE.model}, open <strong className="text-white">LG Content Store</strong>, search for <strong className="text-white">Developer Mode</strong>, and install it.</li>
              <li>Open <strong className="text-white">Developer Mode</strong>, sign in with a free LG Developer account, turn <strong className="text-white">Dev Mode Status ON</strong>, and let the TV reboot.</li>
              <li>After rebooting, reopen Developer Mode and enable <strong className="text-white">Key Server</strong>. Note the TV’s <strong className="text-white">IP Address</strong> and <strong className="text-white">Passphrase</strong>.</li>
              <li>On a Windows, Mac, or Linux computer on the same Wi-Fi network, install <strong className="text-white">webOS Dev Manager</strong> (open-source GUI for LG TVs).</li>
              <li>Connect to your TV using its IP address and passphrase, click <strong className="text-white">Install</strong>, and select <code className="font-mono text-white">{ipkName}</code>.</li>
            </ol>
            <div className="rounded-lg border border-white/10 bg-[#15181F] px-4 py-3 text-xs text-[#B8C0CF] space-y-2">
              <p>
                LG automatically expires Developer Mode sessions unless renewed. Open Developer Mode on the TV occasionally and press <strong className="text-white">Extend</strong> to keep sideloaded apps installed.
              </p>
              <p>
                <strong className="text-white">Auto-Updating Playlists &amp; Tokens (GitHub):</strong> In <strong className="text-white">Package Builder</strong>, enter a public GitHub raw/blob URL (or <code className="font-mono text-white">owner/repo/main/playlist.m3u</code> or JSON <code className="font-mono text-white">{`{ "token": "...", "channels": [...] }`}</code>). Both the preview and your installed LG TV app will automatically refresh rotated stream tokens and channel updates on boot, on schedule, and whenever a stream drops — no reinstall needed.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Method 3 */}
      <section className="border-t border-white/10 py-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-display text-lg font-semibold text-white">
              03. Sideload via LG CLI
            </h2>
            <p className="mt-1.5 text-sm text-[#9BA3B4]">Optional terminal workflow using <code className="font-mono text-white">@webos-tools/cli</code>.</p>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-xs font-medium text-[#C5CBD8]">Your TV IP Address</span>
              <input
                type="text"
                value={tvIp}
                onChange={(e) => setTvIp(e.target.value)}
                placeholder="192.168.1.50"
                className="w-full rounded-md border border-white/12 bg-[#15181F] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#F26422] focus:outline-none"
              />
            </label>
          </div>
          <div className="md:col-span-8 space-y-3">
            <CommandBlock
              label="Step A · Register your LG 32LM636BPTB and fetch SSH key"
              command={`ares-setup-device -a mylg -i "username=prisoner" -i "host=${cleanIp}" -i "port=9922"\nares-novacom --device mylg --getkey`}
            />
            <CommandBlock
              label="Step B · Install the downloaded .IPK package"
              command={`ares-install --device mylg ${ipkName}`}
            />
            <CommandBlock
              label="Step C · Launch Toffee TV on your screen"
              command={`ares-launch --device mylg ${appId}`}
            />
            <CommandBlock
              label="Optional · Repackage from the Source .ZIP"
              command={`ares-package ./${appId} -o ./out`}
            />
          </div>
        </div>
      </section>

      {/* Method 4 */}
      <section className="border-t border-white/10 py-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-display text-lg font-semibold text-white">
              04. Instant No-Install Options
            </h2>
            <p className="mt-1.5 text-sm text-[#9BA3B4]">Works immediately without Developer Mode.</p>
          </div>
          <div className="md:col-span-8 space-y-3 text-sm leading-relaxed text-[#C8CFDC]">
            <p>
              <strong className="text-white">LG Web Browser:</strong> Open the built-in browser on your TV, go to{' '}
              <a
                href="https://toffeelive.com/en"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-white underline decoration-white/30 underline-offset-4 hover:decoration-[#F26422]"
              >
                <span>toffeelive.com/en</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              , and bookmark it to your Quick Access bar.
            </p>
            <p>
              <strong className="text-white">Screen Share / Casting:</strong> Open the Toffee mobile app on Android or iOS and use LG Screen Share (Miracast) or wireless display casting to mirror live matches and movies onto the 32&quot; IPS panel.
            </p>
            <p className="text-xs text-[#8D96A8]">
              Note: Android <code className="font-mono">.apk</code> files cannot be installed on LG webOS TVs. Only <code className="font-mono">.ipk</code> webOS apps or browser/casting work on {LG_TV_PROFILE.boardType}.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
