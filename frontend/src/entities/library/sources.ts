import agents from './licenses/agents.txt?raw'
import copilot from './licenses/awesome-copilot.txt?raw'
import enterprise from './licenses/enterprise-search.txt?raw'

const hobson = {
  repo: 'wshobson/agents',
  sha: '6bd882757248cbe78282d8625b61fec169bf3045',
  license: 'MIT',
  notice: agents,
}

export const sources: Record<string, {
  repo: string
  sha: string
  license: string
  notice?: string
  package?: string
}> = {
  enterprise: {
    repo: 'anthropics/knowledge-work-plugins',
    sha: 'cda82fc853026cda5cfac488ea6d931cf5c89859',
    license: 'Apache-2.0',
    notice: enterprise,
    package: 'enterprise-search 1.3.0',
  },
  copilot: {
    repo: 'github/awesome-copilot',
    sha: '72b50b3a8e3730d0d4f715cb8202740894414f74',
    license: 'MIT',
    notice: copilot,
  },
  python: { ...hobson, package: 'python-development 1.2.6' },
  refactoring: { ...hobson, package: 'code-refactoring 1.2.6' },
  cloudflare: {
    repo: 'cloudflare/mcp-server-cloudflare',
    sha: 'a21972e219289337731a066befb5c66886b9ce7b',
    license: 'Apache-2.0',
    package: 'docs-ai-search 0.5.0',
  },
}
