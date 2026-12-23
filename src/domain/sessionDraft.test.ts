import { describe, expect, it } from 'vitest';
import {
  FROZEN_INVALID_SESSION_DRAFTS_V1,
  FROZEN_SESSION_DRAFT_V1,
  cloneFixture,
} from '../../tests/fixtures/persistence';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from './session';
import {
  SESSION_DRAFT_LEGACY_VERSION,
  SESSION_DRAFT_VERSION,
  createSessionDraftSnapshot,
  getSessionDraftRecoveryErrorMessage,
  validateSessionDraft,
  validateSessionDraftResult,
  validateSessionDraftV1,
  validateSessionDraftV2,
  type SessionDraftSource,
} from './sessionDraft';
import { GUESSBOARD_TEMPLATE } from './template';

function makeSource(): SessionDraftSource {
  const images: Record<string, ImageRecord> = {
    'image-1': {
      id: 'image-1',
      fileName: 'foto.jpg',
      format: 'jpeg',
      width: 1200,
      height: 800,
      original: new Blob(['original'], { type: 'image/jpeg' }),
      thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
      thumbnailUrl: 'blob:thumbnail-1',
    },
  };
  const characters: Record<string, CharacterRecord> = {
    'character-1': {
      id: 'character-1',
      imageId: 'image-1',
      name: 'José Peña',
      focalPoint: { x: 0.25, y: 0.75 },
      zoom: 1.8,
    },
  };
  const slots = createMainSlots();
  slots[2] = 'character-1';

  return {
    images,
    characters,
    slots,
    activeView: 'sheet',
    activeCharacterId: 'character-1',
    visibleSide: 'red',
    includeCutMarks: true,
    includeTitleBar: false,
    colorGridLines: false,
    sheetTitle: 'Animales',
  };
}

describe('session draft snapshot', () => {
  it('serializes metadata and layout without image blobs or object URLs', () => {
    const snapshot = createSessionDraftSnapshot(makeSource(), 1234);

    expect(snapshot).toEqual({
      version: SESSION_DRAFT_VERSION,
      savedAt: 1234,
      templateId: GUESSBOARD_TEMPLATE.id,
      templateRevision: GUESSBOARD_TEMPLATE.revision,
      theme: { id: 'none', revision: 1 },
      images: {
        'image-1': {
          id: 'image-1',
          fileName: 'foto.jpg',
          format: 'jpeg',
          width: 1200,
          height: 800,
        },
      },
      characters: {
        'character-1': {
          id: 'character-1',
          imageId: 'image-1',
          name: 'José Peña',
          focalPoint: { x: 0.25, y: 0.75 },
          zoom: 1.8,
        },
      },
      slots: expect.arrayContaining(['character-1']),
      activeView: 'sheet',
      activeCharacterId: 'character-1',
      visibleSide: 'red',
      includeCutMarks: true,
      includeTitleBar: false,
      colorGridLines: false,
      sheetTitle: 'Animales',
    });
    expect(snapshot.slots).toHaveLength(24);
    expect(snapshot.slots[2]).toBe('character-1');
    expect(
      Object.values(snapshot.images).some((image) =>
        Object.hasOwn(image, 'original'),
      ),
    ).toBe(false);
    expect(
      Object.values(snapshot.images).some((image) =>
        Object.hasOwn(image, 'thumbnailUrl'),
      ),
    ).toBe(false);
  });

  it('validates and copies a saved snapshot', () => {
    const snapshot = createSessionDraftSnapshot(makeSource(), 1234);
    const validated = validateSessionDraft(snapshot);

    expect(validated).toEqual(snapshot);
    expect(validated).not.toBe(snapshot);
    expect(validated!.characters['character-1']!.focalPoint).not.toBe(
      snapshot.characters['character-1']!.focalPoint,
    );
    expect(validated!.slots).not.toBe(snapshot.slots);
  });

  it('writes version 2 with the committed theme and rejects unknown themes and versions safely', () => {
    const themed = createSessionDraftSnapshot(
      {
        ...makeSource(),
        theme: { id: 'galaxy', revision: 1 },
      },
      1234,
    );
    expect(themed.version).toBe(SESSION_DRAFT_VERSION);
    expect(themed.theme).toEqual({ id: 'galaxy', revision: 1 });
    expect(validateSessionDraftV2(themed)).toEqual({
      ok: true,
      snapshot: themed,
    });

    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        theme: { id: 'unknown', revision: 1 },
      }),
    ).toEqual({ ok: false, error: 'unsupported-theme' });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        theme: { id: 'galaxy', revision: 2 },
      }),
    ).toEqual({ ok: false, error: 'unsupported-theme' });
    expect(
      validateSessionDraftResult({ ...structuredClone(themed), version: 3 }),
    ).toEqual({ ok: false, error: 'unsupported-version' });
    expect(validateSessionDraft({ ...themed, version: 3 })).toBeNull();

    const withoutTheme: Record<string, unknown> = {
      ...structuredClone(themed),
    };
    delete withoutTheme.theme;
    expect(validateSessionDraftResult(withoutTheme)).toEqual({
      ok: false,
      error: 'malformed',
    });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        theme: { id: 'galaxy', revision: 1, extra: true },
      }),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        extra: true,
      }),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        templateId: 'other-template',
      }),
    ).toEqual({ ok: false, error: 'unsupported-template' });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        templateRevision: 99,
      }),
    ).toEqual({ ok: false, error: 'unsupported-template' });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        templateId: 42,
      }),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult({
        ...structuredClone(themed),
        templateRevision: '1',
      }),
    ).toEqual({ ok: false, error: 'malformed' });
  });

  it('validates frozen version 1 drafts first and migrates them to Sin tema revision 1', () => {
    const frozen = cloneFixture(FROZEN_SESSION_DRAFT_V1);
    const legacy = validateSessionDraftV1(frozen);

    expect(legacy.ok).toBe(true);

    if (!legacy.ok) {
      return;
    }

    expect(legacy.snapshot).toEqual({
      ...frozen,
      version: SESSION_DRAFT_VERSION,
      theme: { id: 'none', revision: 1 },
    });
    expect('theme' in FROZEN_SESSION_DRAFT_V1).toBe(false);
    expect(FROZEN_SESSION_DRAFT_V1.version).toBe(SESSION_DRAFT_LEGACY_VERSION);

    expect(validateSessionDraftResult(frozen)).toEqual(legacy);
    expect(validateSessionDraftResult({ ...frozen, version: 1.5 })).toEqual({
      ok: false,
      error: 'malformed',
    });
    expect(
      validateSessionDraftResult({
        ...frozen,
        templateRevision: 99,
      }),
    ).toEqual({ ok: false, error: 'unsupported-template' });
    expect(
      validateSessionDraftResult({
        ...frozen,
        templateId: 42,
      }),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult({
        ...frozen,
        templateRevision: '1',
      }),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult({
        ...frozen,
        theme: { id: 'none', revision: 1 },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateSessionDraftResult(
        cloneFixture(FROZEN_INVALID_SESSION_DRAFTS_V1.corruptShape),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult(
        cloneFixture(FROZEN_INVALID_SESSION_DRAFTS_V1.withTheme),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult(
        cloneFixture(
          FROZEN_INVALID_SESSION_DRAFTS_V1.missingCharacterReference,
        ),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult(
        cloneFixture(FROZEN_INVALID_SESSION_DRAFTS_V1.duplicateSlot),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateSessionDraftResult(
        cloneFixture(FROZEN_INVALID_SESSION_DRAFTS_V1.wrongTemplate),
      ),
    ).toEqual({ ok: false, error: 'unsupported-template' });
    expect(
      validateSessionDraftResult(
        cloneFixture(FROZEN_INVALID_SESSION_DRAFTS_V1.wrongVersion),
      ),
    ).toEqual({ ok: false, error: 'unsupported-version' });
  });

  it('rejects corrupt, incompatible and reference-broken drafts', () => {
    const snapshot = createSessionDraftSnapshot(makeSource(), 1234);

    expect(validateSessionDraft(null)).toBeNull();
    expect(validateSessionDraft('draft')).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, templateId: 'other-template' }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, templateRevision: 99 }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, slots: snapshot.slots.slice(0, 3) }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, activeView: 'unknown' }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, visibleSide: 'green' }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, includeCutMarks: 'yes' }),
    ).toBeNull();
    expect(validateSessionDraft({ ...snapshot, sheetTitle: 42 })).toBeNull();
    expect(
      validateSessionDraft({
        ...snapshot,
        activeCharacterId: 'missing-character',
      }),
    ).toBeNull();

    const missingImage = structuredClone(snapshot);
    delete missingImage.images['image-1'];
    expect(validateSessionDraft(missingImage)).toBeNull();

    const invalidImage = structuredClone(snapshot);
    invalidImage.images['image-1']!.width = 0;
    expect(validateSessionDraft(invalidImage)).toBeNull();

    const invalidFormat = structuredClone(snapshot);
    (invalidFormat.images['image-1'] as { format: string }).format = 'svg';
    expect(validateSessionDraft(invalidFormat)).toBeNull();

    const invalidCharacter = structuredClone(snapshot);
    invalidCharacter.characters['character-1']!.focalPoint.x = 1.5;
    expect(validateSessionDraft(invalidCharacter)).toBeNull();

    const invalidZoom = structuredClone(snapshot);
    invalidZoom.characters['character-1']!.zoom = 99;
    expect(validateSessionDraft(invalidZoom)).toBeNull();

    const invalidCharacterImage = structuredClone(snapshot);
    invalidCharacterImage.characters['character-1']!.imageId = 'missing-image';
    expect(validateSessionDraft(invalidCharacterImage)).toBeNull();

    const duplicateSlots = structuredClone(snapshot);
    duplicateSlots.slots[0] = 'character-1';
    expect(validateSessionDraft(duplicateSlots)).toBeNull();

    const missingCharacterSlot = structuredClone(snapshot);
    missingCharacterSlot.slots[0] = 'missing-character';
    expect(validateSessionDraft(missingCharacterSlot)).toBeNull();

    const empty = structuredClone(snapshot);
    empty.images = {};
    empty.characters = {};
    empty.slots = createMainSlots();
    empty.activeCharacterId = null;
    expect(validateSessionDraft(empty)).toBeNull();
  });

  it('provides distinct recovery messages for corruption and unsupported formats or themes', () => {
    expect(getSessionDraftRecoveryErrorMessage('malformed')).toMatch(
      /no se pudo recuperar/,
    );
    expect(getSessionDraftRecoveryErrorMessage('unsupported-version')).toMatch(
      /no reconoce el formato del borrador/,
    );
    expect(getSessionDraftRecoveryErrorMessage('unsupported-theme')).toMatch(
      /no reconoce el tema del borrador/,
    );
    expect(getSessionDraftRecoveryErrorMessage('unsupported-template')).toMatch(
      /no reconoce la plantilla del borrador/,
    );
    for (const error of [
      'unsupported-version',
      'unsupported-theme',
      'unsupported-template',
    ] as const) {
      expect(getSessionDraftRecoveryErrorMessage(error)).toMatch(
        /no se ha borrado/i,
      );
    }
  });
});
