export const LAYER_ZONES = [
  {
    target: './packages/schema',
    from: './packages/matcher',
    message: 'Layer violation: packages/schema must not depend on packages/matcher.',
  },
  {
    target: './packages/schema',
    from: './packages/exporters',
    message: 'Layer violation: packages/schema must not depend on packages/exporters.',
  },
  {
    target: './packages/schema',
    from: './packages/pipeline',
    message: 'Layer violation: packages/schema must not depend on packages/pipeline.',
  },
  {
    target: './packages/schema',
    from: './apps/web',
    message: 'Layer violation: packages/schema must not depend on apps/web.',
  },
  {
    target: './packages/matcher',
    from: './packages/exporters',
    message: 'Layer violation: packages/matcher must not depend on packages/exporters.',
  },
  {
    target: './packages/matcher',
    from: './packages/pipeline',
    message: 'Layer violation: packages/matcher must not depend on packages/pipeline.',
  },
  {
    target: './packages/matcher',
    from: './apps/web',
    message: 'Layer violation: packages/matcher must not depend on apps/web.',
  },
  {
    target: './packages/exporters',
    from: './packages/matcher',
    message: 'Layer violation: packages/exporters must not depend on packages/matcher.',
  },
  {
    target: './packages/exporters',
    from: './packages/pipeline',
    message: 'Layer violation: packages/exporters must not depend on packages/pipeline.',
  },
  {
    target: './packages/exporters',
    from: './apps/web',
    message: 'Layer violation: packages/exporters must not depend on apps/web.',
  },
  {
    target: './packages/pipeline',
    from: './apps/web',
    message: 'Layer violation: packages/pipeline must not depend on apps/web.',
  },
  {
    target: './apps/web',
    from: './packages/pipeline',
    message: 'Layer violation (§9.2): apps/web must not import packages/pipeline internals.',
  },
  {
    target: './apps/web',
    from: './packages/matcher',
    message: 'Layer violation (§9.2): apps/web must consume static schema contracts, not matcher.',
  },
];
