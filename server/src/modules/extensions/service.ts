import {
  type DeclarativeExtensionManifest,
  type ExtensionCatalogDto,
  type ExtensionConflict,
  type ExtensionPermission,
  detectExtensionConflicts,
  validateExtensionManifest
} from '@codeorbit/shared';
import { Types } from 'mongoose';
import { recordAuditLog } from '../../core/audit/auditLog.model.js';
import { AppError } from '../../core/errors/AppError.js';
import {
  type ExtensionDoc,
  ExtensionModel,
  type InstalledExtensionDoc,
  InstalledExtensionModel
} from './model.js';

const STARTER_EXTENSIONS: readonly DeclarativeExtensionManifest[] = [
  {
    apiVersion: '1.0',
    slug: 'codeorbit-midnight-theme',
    name: 'CodeArena Midnight Theme',
    version: '1.0.0',
    description: 'High-contrast deep slate theme crafted for long coding sessions.',
    permissions: ['editor.theme'],
    contributes: {
      theme: {
        name: 'Midnight Orbit',
        background: '#090d1a',
        foreground: '#e2e8f0',
        accent: '#38bdf8',
        selection: '#1d4ed8'
      }
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-dsa-snippets',
    name: 'DSA Competitive Snippets',
    version: '1.0.0',
    description: 'Declarative BFS, DFS, binary search, and fast I/O snippets for JS & Python.',
    permissions: ['editor.snippets'],
    contributes: {
      snippets: [
        {
          prefix: 'bsearch',
          language: 'javascript',
          body: 'let lo = 0, hi = arr.length;\nwhile (lo < hi) {\n  const mid = (lo + hi) >> 1;\n  if (arr[mid] < target) lo = mid + 1;\n  else hi = mid;\n}',
          description: 'Lower-bound binary search template'
        },
        {
          prefix: 'pyfast',
          language: 'python',
          body: 'import sys\ndata = sys.stdin.read().split()',
          description: 'Fast stdin reader for Python DSA'
        }
      ]
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-web-snippets',
    name: 'Web Starter Snippets',
    version: '1.0.0',
    description: 'Clean HTML5 boilerplate and responsive CSS grid snippets.',
    permissions: ['editor.snippets', 'workspace.settings'],
    contributes: {
      snippets: [
        {
          prefix: 'html5',
          language: 'html',
          body: '<!doctype html>\n<html lang="en">\n<head><meta charset="UTF-8" /></head>\n<body></body>\n</html>',
          description: 'Semantic HTML5 skeleton'
        }
      ],
      settings: {
        'editor.tabSize': 2
      }
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-react-snippets',
    name: 'React 19 & Tailwind Snippets',
    version: '1.0.0',
    description:
      'Productivity snippets for React functional components, hooks (useState/useEffect), and Tailwind cards.',
    permissions: ['editor.snippets'],
    contributes: {
      snippets: [
        {
          prefix: 'rfc',
          language: 'javascript',
          body: "import { useState } from 'react';\n\nexport default function Component() {\n  const [value, setValue] = useState('');\n  return (\n    <section>\n      <h2>Component</h2>\n    </section>\n  );\n}",
          description: 'React Functional Component with useState'
        },
        {
          prefix: 'rfct',
          language: 'typescript',
          body: "import { type ReactElement, useState } from 'react';\n\nexport function Component(): ReactElement {\n  const [count, setCount] = useState<number>(0);\n  return <button onClick={() => setCount((c) => c + 1)}>Count: {count}</button>;\n}",
          description: 'Typed React TypeScript Component'
        },
        {
          prefix: 'useeff',
          language: 'javascript',
          body: 'useEffect(() => {\n  // setup\n  return () => {\n    // cleanup\n  };\n}, []);',
          description: 'React useEffect hook with cleanup'
        },
        {
          prefix: 'twcard',
          language: 'html',
          body: '<div class="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg">\n  <h3 class="text-base font-semibold text-white">Title</h3>\n  <p class="mt-1 text-sm text-slate-400">Description</p>\n</div>',
          description: 'Dark Tailwind CSS Card block'
        }
      ]
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-backend-snippets',
    name: 'Express & FastAPI API Snippets',
    version: '1.0.0',
    description: 'Ready-to-use REST route handlers and Pydantic/Express middleware templates.',
    permissions: ['editor.snippets'],
    contributes: {
      snippets: [
        {
          prefix: 'exproute',
          language: 'javascript',
          body: "app.get('/api/items', async (req, res, next) => {\n  try {\n    res.json({ ok: true, items: [] });\n  } catch (err) {\n    next(err);\n  }\n});",
          description: 'Express async GET route with error forwarding'
        },
        {
          prefix: 'fastroute',
          language: 'python',
          body: '@app.get("/api/items")\ndef list_items():\n    return {"ok": True, "items": []}',
          description: 'FastAPI GET endpoint handler'
        },
        {
          prefix: 'fastmodel',
          language: 'python',
          body: 'from pydantic import BaseModel\n\nclass ItemCreate(BaseModel):\n    name: str\n    count: int = 1',
          description: 'FastAPI Pydantic request schema'
        }
      ]
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-cpp-java-snippets',
    name: 'C++ 17 & Java 21 DSA Snippets',
    version: '1.0.0',
    description: 'Fast I/O, BFS queue, and competitive templates for C++ 17 and OpenJDK 21.',
    permissions: ['editor.snippets'],
    contributes: {
      snippets: [
        {
          prefix: 'cppfast',
          language: 'cpp',
          body: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n  ios::sync_with_stdio(false);\n  cin.tie(nullptr);\n  return 0;\n}',
          description: 'C++17 fast stdin/stdout main skeleton'
        },
        {
          prefix: 'jfast',
          language: 'java',
          body: 'import java.io.*;\nimport java.util.*;\n\npublic class Main {\n  public static void main(String[] args) throws Exception {\n    BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n    String line = br.readLine();\n    System.out.println(line);\n  }\n}',
          description: 'Java 21 BufferedReader fast I/O skeleton'
        }
      ]
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-dracula-theme',
    name: 'Dracula Neon Editor Theme',
    version: '1.0.0',
    description: 'Classic Dracula dark palette with vibrant purple and pink cursor highlights.',
    permissions: ['editor.theme'],
    contributes: {
      theme: {
        name: 'Dracula Neon',
        background: '#1e1f29',
        foreground: '#f8f8f2',
        accent: '#bd93f9',
        selection: '#44475a'
      }
    }
  },
  {
    apiVersion: '1.0',
    slug: 'codeorbit-quick-commands',
    name: 'Quick Dev Commands & Shortcuts',
    version: '1.0.0',
    description:
      'Adds safe keyboard shortcuts and Command Palette actions for TODO markers, header comments, and wrap toggle.',
    permissions: ['editor.commands', 'editor.keybindings'],
    contributes: {
      commands: [
        {
          id: 'quick.insert-todo',
          title: 'Insert TODO Comment Block',
          insertText: '// TODO: '
        },
        {
          id: 'quick.insert-divider',
          title: 'Insert Section Divider Comment',
          insertText:
            '// ==========================================\n// Section\n// ==========================================\n'
        }
      ],
      keybindings: [
        {
          key: 'Alt+Shift+T',
          commandId: 'quick.insert-todo'
        },
        {
          key: 'Alt+Shift+D',
          commandId: 'quick.insert-divider'
        }
      ]
    }
  }
];

function toCatalogDto(
  doc: ExtensionDoc,
  installed?: InstalledExtensionDoc | null
): ExtensionCatalogDto {
  return {
    id: doc._id.toString(),
    slug: doc.slug,
    name: doc.name,
    version: doc.version,
    apiVersion: doc.apiVersion,
    description: doc.description,
    permissions: doc.permissions,
    status: doc.status,
    manifest: doc.manifest,
    installed: installed
      ? {
          enabled: installed.enabled,
          installedVersion: installed.installedVersion,
          needsReconsent: installed.needsReconsent,
          disabledReason: installed.disabledReason,
          priority: installed.priority
        }
      : null
  };
}

export class ExtensionsService {
  constructor(private readonly featureExtensionsEnabled: boolean) {}

  private assertEnabled(): void {
    if (!this.featureExtensionsEnabled) {
      throw new AppError('SERVICE_UNAVAILABLE', 'Extensions marketplace is currently disabled');
    }
  }

  async ensureSeeded(): Promise<void> {
    for (const manifest of STARTER_EXTENSIONS) {
      const exists = await ExtensionModel.findOne({ slug: manifest.slug })
        .select('_id')
        .lean()
        .exec();
      if (exists) continue;
      try {
        await ExtensionModel.create({
          slug: manifest.slug,
          authorId: null,
          name: manifest.name,
          description: manifest.description,
          version: manifest.version,
          apiVersion: manifest.apiVersion,
          permissions: manifest.permissions,
          manifest,
          status: 'approved'
        });
      } catch (err) {
        if (
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: unknown }).code === 11000
        ) {
          continue;
        }
        throw err;
      }
    }
  }

  async listCatalog(userId: string): Promise<{ extensions: ExtensionCatalogDto[] }> {
    await this.ensureSeeded();
    const uid = new Types.ObjectId(userId);
    const [docs, installedDocs] = await Promise.all([
      ExtensionModel.find({
        $or: [{ status: 'approved' }, { authorId: uid, status: { $ne: 'removed' } }]
      })
        .sort({ name: 1 })
        .exec(),
      InstalledExtensionModel.find({ userId: uid }).exec()
    ]);
    const instMap = new Map(installedDocs.map((i) => [i.extensionId.toString(), i]));
    return {
      extensions: docs.map((d) => toCatalogDto(d, instMap.get(d._id.toString()) ?? null))
    };
  }

  async listInstalled(userId: string): Promise<{ extensions: ExtensionCatalogDto[] }> {
    await this.ensureSeeded();
    const installedDocs = await InstalledExtensionModel.find({
      userId: new Types.ObjectId(userId)
    })
      .sort({ priority: 1 })
      .exec();

    const extIds = installedDocs.map((i) => i.extensionId);
    const extDocs = await ExtensionModel.find({ _id: { $in: extIds } }).exec();
    const extMap = new Map(extDocs.map((e) => [e._id.toString(), e]));

    const result: ExtensionCatalogDto[] = [];
    for (const inst of installedDocs) {
      const ext = extMap.get(inst.extensionId.toString());
      if (ext) result.push(toCatalogDto(ext, inst));
    }
    return { extensions: result };
  }

  async publishExtension(userId: string, rawManifest: unknown): Promise<ExtensionCatalogDto> {
    this.assertEnabled();
    const validated = validateExtensionManifest(rawManifest);
    if (!validated.ok) {
      throw new AppError('MANIFEST_INVALID', validated.reason, { details: validated.details });
    }
    const m = validated.manifest;

    const existing = await ExtensionModel.findOne({ slug: m.slug }).exec();
    if (existing) {
      throw new AppError('FILE_EXISTS', `An extension with slug "${m.slug}" already exists`);
    }

    const created = await ExtensionModel.create({
      slug: m.slug,
      authorId: new Types.ObjectId(userId),
      name: m.name,
      description: m.description,
      version: m.version,
      apiVersion: m.apiVersion,
      permissions: m.permissions,
      manifest: m,
      status: 'private'
    });

    return toCatalogDto(created, null);
  }

  /**
   * Updates an author's extension manifest.
   * Security invariant (EC-138 / TC-SEC-P7-05): if the new version requests ANY permission
   * not already consented to by an installed user, that installation is auto-disabled
   * (`enabled: false, needsReconsent: true`) until the user explicitly re-consents.
   */
  async updateExtension(
    userId: string,
    slug: string,
    rawManifest: unknown
  ): Promise<{ extension: ExtensionCatalogDto; disabledInstallations: number }> {
    this.assertEnabled();
    const validated = validateExtensionManifest(rawManifest);
    if (!validated.ok) {
      throw new AppError('MANIFEST_INVALID', validated.reason, { details: validated.details });
    }
    const m = validated.manifest;
    if (m.slug !== slug) {
      throw new AppError('MANIFEST_INVALID', 'Manifest slug must match route slug');
    }

    const existing = await ExtensionModel.findOne({
      slug,
      authorId: new Types.ObjectId(userId)
    }).exec();
    if (!existing) {
      throw new AppError('NOT_FOUND');
    }

    existing.name = m.name;
    existing.description = m.description;
    existing.version = m.version;
    existing.apiVersion = m.apiVersion;
    existing.permissions = m.permissions;
    existing.manifest = m;
    await existing.save();

    const installations = await InstalledExtensionModel.find({
      extensionId: existing._id
    }).exec();

    let disabledInstallations = 0;
    for (const inst of installations) {
      const consented = new Set<string>(inst.consentedPermissions);
      const escalated = m.permissions.some((p) => !consented.has(p));
      if (escalated) {
        inst.enabled = false;
        inst.needsReconsent = true;
        inst.disabledReason = 'New permissions requested in update; re-consent required (EC-138)';
        disabledInstallations += 1;
      } else {
        inst.installedVersion = m.version;
      }
      await inst.save();
    }

    return { extension: toCatalogDto(existing, null), disabledInstallations };
  }

  async installExtension(
    userId: string,
    slug: string,
    priority = 10
  ): Promise<{ extension: ExtensionCatalogDto; conflicts: ExtensionConflict[] }> {
    this.assertEnabled();
    await this.ensureSeeded();

    const uid = new Types.ObjectId(userId);
    const ext = await ExtensionModel.findOne({
      slug,
      $or: [{ status: 'approved' }, { authorId: uid, status: 'private' }]
    }).exec();
    if (!ext) {
      throw new AppError('NOT_FOUND');
    }

    // Detect conflicts against currently enabled installed extensions (EC-136)
    const installedList = await this.listInstalled(userId);
    const conflicts = detectExtensionConflicts(
      installedList.extensions
        .filter((e) => e.installed?.enabled)
        .map((e) => ({ slug: e.slug, manifest: e.manifest })),
      ext.manifest
    );

    const installed = await InstalledExtensionModel.findOneAndUpdate(
      { userId: uid, extensionId: ext._id },
      {
        $set: {
          extensionSlug: ext.slug,
          installedVersion: ext.version,
          consentedPermissions: ext.permissions,
          enabled: true,
          needsReconsent: false,
          disabledReason: null,
          priority
        }
      },
      { upsert: true, returnDocument: 'after' }
    ).exec();

    return { extension: toCatalogDto(ext, installed), conflicts };
  }

  async reconsentExtension(userId: string, slug: string): Promise<ExtensionCatalogDto> {
    this.assertEnabled();
    const ext = await ExtensionModel.findOne({ slug, status: { $ne: 'removed' } }).exec();
    if (!ext) throw new AppError('NOT_FOUND');

    const inst = await InstalledExtensionModel.findOne({
      userId: new Types.ObjectId(userId),
      extensionId: ext._id
    }).exec();
    if (!inst) throw new AppError('NOT_FOUND');

    inst.installedVersion = ext.version;
    inst.consentedPermissions = ext.permissions;
    inst.enabled = true;
    inst.needsReconsent = false;
    inst.disabledReason = null;
    await inst.save();

    return toCatalogDto(ext, inst);
  }

  async uninstallExtension(userId: string, slug: string): Promise<{ uninstalled: true }> {
    const deleted = await InstalledExtensionModel.findOneAndDelete({
      userId: new Types.ObjectId(userId),
      extensionSlug: slug
    }).exec();
    if (!deleted) {
      throw new AppError('NOT_FOUND');
    }
    return { uninstalled: true };
  }

  /**
   * Runtime permission boundary check (EC-039 / TC-SEC-P7-04):
   * Denies undeclared or unconsented capabilities with 403 PERMISSION_DENIED_EXT and logs AuditLogs.
   */
  async assertCapability(
    userId: string,
    slug: string,
    capability: ExtensionPermission
  ): Promise<{ allowed: true }> {
    const inst = await InstalledExtensionModel.findOne({
      userId: new Types.ObjectId(userId),
      extensionSlug: slug
    }).exec();

    if (!inst || !inst.enabled || !inst.consentedPermissions.includes(capability)) {
      await recordAuditLog({
        actorId: userId,
        action: 'extension.permission_denied',
        resourceId: slug,
        meta: { capability, enabled: inst?.enabled ?? false }
      });
      throw new AppError(
        'PERMISSION_DENIED_EXT',
        `Extension "${slug}" lacks required permission "${capability}"`
      );
    }

    return { allowed: true };
  }

  /**
   * Moderator removal hook (EC-139 / TC-SEC-P7-05): marks extension removed and force-disables all user installs.
   */
  async moderateRemoveExtension(
    actorId: string,
    slug: string,
    reason = 'Removed by moderator'
  ): Promise<{ affectedUsers: number }> {
    const ext = await ExtensionModel.findOneAndUpdate(
      { slug },
      { $set: { status: 'removed' } },
      { returnDocument: 'after' }
    ).exec();
    if (!ext) throw new AppError('NOT_FOUND');

    const res = await InstalledExtensionModel.updateMany(
      { extensionId: ext._id },
      {
        $set: {
          enabled: false,
          disabledReason: reason
        }
      }
    ).exec();

    await recordAuditLog({
      actorId,
      action: 'extension.moderated_removed',
      resourceId: slug,
      meta: { reason, affectedUsers: res.modifiedCount }
    });

    return { affectedUsers: res.modifiedCount };
  }

  async purgeUserExtensions(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const oid = new Types.ObjectId(userId);
    const [instRes, ownExtRes] = await Promise.all([
      InstalledExtensionModel.deleteMany({ userId: oid }).exec(),
      ExtensionModel.deleteMany({ ownerId: oid, visibility: 'private' }).exec()
    ]);
    return (instRes.deletedCount ?? 0) + (ownExtRes.deletedCount ?? 0);
  }
}
