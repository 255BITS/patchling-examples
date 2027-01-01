window.sculpture = {
  build({ group, box, ball, tube, lathe, extrude, pipe, ring }) {
    const steel = { color: "#c8d0d8", rough: 0.28, metal: 0.82 };
    const darkSteel = { color: "#58626d", rough: 0.45, metal: 0.72 };
    const gold = { color: "#e0b040", rough: 0.26, metal: 0.86 };
    const blue = { color: "#2c5ea8", rough: 0.82, metal: 0.04 };
    const darkBlue = { color: "#1d4075", rough: 0.86, metal: 0.04 };
    const red = { color: "#d13438", rough: 0.68, metal: 0.04 };
    const leather = { color: "#6b442a", rough: 0.76, metal: 0.04 };
    const eyeGlow = { color: "#fff0c8", rough: 0.25, metal: 0.0, glow: "#ffe090" };

    // Left and right legs (origin at hip joint y = 0.34)
    const makeLeg = (name, x) =>
      group(
        { name, at: [x, 0.34, 0] },
        // Hip ball to overlap torso
        ball(0.095, darkSteel, { at: [0, 0, 0], detail: 14 }),
        // Upper leg / tunic peek
        tube(0.088, 0.082, 0.14, blue, { at: [0, -0.07, 0], detail: 14 }),
        // Knee guard
        ball([0.075, 0.065, 0.07], steel, { at: [0, -0.14, 0.02], detail: 12 }),
        // Greave
        tube(0.082, 0.09, 0.14, steel, { at: [0, -0.21, 0], detail: 14 }),
        // Chunky boot
        box([0.16, 0.09, 0.22], leather, { at: [0, -0.295, 0.035], round: 0.032 }),
        // Boot toe cap
        ball([0.078, 0.052, 0.085], steel, { at: [0, -0.295, 0.105], detail: 14 })
      );

    // Round helmet + red plume
    const plume = group(
      { name: "plume", at: [0, 0.22, -0.01] },
      // Gold plume holder
      tube(0.045, 0.03, 0.07, gold, { at: [0, 0.02, 0], detail: 12 }),
      // Main curved plume body
      pipe(
        [
          [0, 0.05, 0],
          [0, 0.15, -0.03],
          [0, 0.20, -0.12],
          [0, 0.13, -0.22],
          [0, 0.01, -0.25],
        ],
        [0.045, 0.075, 0.082, 0.058, 0.02],
        red,
        { detail: 14 }
      ),
      // Side tuft for fuller toy look
      ball([0.065, 0.08, 0.09], red, { at: [0, 0.16, -0.09], detail: 12 })
    );

    const head = group(
      { name: "head", at: [0, 0.34, 0] },
      // Neck collar
      tube(0.16, 0.19, 0.08, darkSteel, { at: [0, -0.02, 0], detail: 18 }),
      // Main round helmet dome
      ball([0.23, 0.22, 0.23], steel, { at: [0, 0.06, 0], detail: 24 }),
      // Gold crest ridge
      box([0.045, 0.05, 0.28], gold, { at: [0, 0.25, -0.01], round: 0.02 }),
      // Helmet brim band
      ring(0.225, 0.024, gold, { at: [0, 0.02, 0], detail: 24 }),
      // Dark visor slit recess
      box([0.26, 0.075, 0.08], darkSteel, { at: [0, 0.06, 0.19], round: 0.02 }),
      // Friendly glowing eyes inside visor
      ball([0.028, 0.028, 0.015], eyeGlow, { at: [-0.058, 0.06, 0.228], detail: 12 }),
      ball([0.028, 0.028, 0.015], eyeGlow, { at: [0.058, 0.06, 0.228], detail: 12 }),
      // Cheek rivets
      ball(0.022, gold, { at: [-0.215, 0.02, 0.08], detail: 10 }),
      ball(0.022, gold, { at: [0.215, 0.02, 0.08], detail: 10 }),
      // Chin guard
      box([0.22, 0.07, 0.12], steel, { at: [0, -0.02, 0.15], round: 0.028 }),
      plume
    );

    // Blue cloak hanging from shoulders down the back
    const cloak = group(
      { name: "cloak", at: [0, 0.29, -0.17] },
      // Shoulder clasp roll
      box([0.46, 0.095, 0.13], blue, { at: [0, 0.01, 0.01], round: 0.04 }),
      // Gold clasp buttons
      ball(0.032, gold, { at: [-0.14, 0.01, 0.08], detail: 10 }),
      ball(0.032, gold, { at: [0.14, 0.01, 0.08], detail: 10 }),
      // Main cape sheet
      extrude(
        [
          [-0.21, 0],
          [0.21, 0],
          [0.28, -0.44],
          [0.08, -0.48],
          [-0.08, -0.48],
          [-0.28, -0.44],
        ],
        0.045,
        blue,
        { at: [0, -0.01, -0.05], turn: [14, 0, 0] }
      ),
      // Subtle lower fold accent
      box([0.48, 0.045, 0.055], darkBlue, { at: [0, -0.44, -0.14], round: 0.02, turn: [14, 0, 0] })
    );

    // Short sword held in right hand
    const sword = group(
      { name: "sword", at: [-0.02, -0.22, 0.09], turn: [52, -12, -10] },
      // Pommel
      ball(0.032, gold, { at: [0, -0.1, 0], detail: 10 }),
      // Grip
      tube(0.022, 0.024, 0.13, leather, { at: [0, -0.02, 0], detail: 10 }),
      // Crossguard
      box([0.16, 0.032, 0.04], gold, { at: [0, 0.055, 0], round: 0.012 }),
      // Short broad blade
      extrude(
        [
          [-0.048, 0.07],
          [0.048, 0.07],
          [0.044, 0.39],
          [0, 0.49],
          [-0.044, 0.39],
        ],
        0.022,
        steel,
        { at: [0, 0, -0.011] }
      ),
      // Center fuller line
      box([0.016, 0.27, 0.028], darkSteel, { at: [0, 0.22, 0], round: 0.005 })
    );

    // Right arm (-x when facing +z)
    const armR = group(
      { name: "armR", at: [-0.28, 0.23, 0] },
      // Pauldron
      ball([0.115, 0.1, 0.115], steel, { at: [-0.01, 0.02, 0], detail: 16 }),
      ring(0.095, 0.016, gold, { at: [-0.01, -0.01, 0], turn: [0, 0, -25], detail: 16 }),
      // Upper & lower arm
      tube(0.068, 0.064, 0.2, darkSteel, { at: [-0.02, -0.1, 0.02], turn: [-18, 0, 10], detail: 14 }),
      // Gauntlet
      ball([0.072, 0.072, 0.072], steel, { at: [-0.03, -0.21, 0.06], detail: 14 }),
      sword
    );

    // Round shield held on left arm
    const shield = group(
      { name: "shield", at: [0.06, -0.15, 0.08], turn: [0, 52, 0] },
      // Main wooden/blue round face
      tube(0.24, 0.24, 0.042, blue, { at: [0, 0, 0], turn: [90, 0, 0], detail: 24 }),
      // Gold rim
      ring(0.235, 0.028, gold, { at: [0, 0, 0.018], turn: [90, 0, 0], detail: 24 }),
      // Red emblem stripes
      box([0.075, 0.38, 0.02], red, { at: [0, 0, 0.02], round: 0.008 }),
      box([0.38, 0.075, 0.02], red, { at: [0, 0, 0.02], round: 0.008 }),
      // Center boss
      ball([0.072, 0.072, 0.042], gold, { at: [0, 0, 0.032], detail: 16 }),
      // Inner handle strap
      box([0.1, 0.04, 0.04], leather, { at: [0, 0, -0.035], round: 0.01 })
    );

    // Left arm (+x when facing +z)
    const armL = group(
      { name: "armL", at: [0.28, 0.23, 0] },
      // Pauldron
      ball([0.115, 0.1, 0.115], steel, { at: [0.01, 0.02, 0], detail: 16 }),
      ring(0.095, 0.016, gold, { at: [0.01, -0.01, 0], turn: [0, 0, 25], detail: 16 }),
      // Upper & lower arm
      tube(0.068, 0.064, 0.2, darkSteel, { at: [0.02, -0.1, 0.02], turn: [-18, 0, -10], detail: 14 }),
      // Gauntlet
      ball([0.072, 0.072, 0.072], steel, { at: [0.03, -0.21, 0.06], detail: 14 }),
      shield
    );

    // Stout body / torso (pivot near hips so body leans naturally)
    const body = group(
      { name: "body", at: [0, 0.36, 0] },
      // Pelvis / tunic skirt
      tube(0.21, 0.24, 0.13, blue, { at: [0, 0.01, 0], detail: 20 }),
      // Barrel-like stout breastplate
      lathe(
        [
          [0.0, 0.0],
          [0.2, 0.0],
          [0.24, 0.1],
          [0.25, 0.2],
          [0.22, 0.29],
          [0.16, 0.34],
          [0.0, 0.34],
        ],
        steel,
        { at: [0, 0.02, 0], detail: 24 }
      ),
      // Front tabard stripe
      box([0.14, 0.22, 0.04], blue, { at: [0, 0.06, 0.215], round: 0.015 }),
      // Red heart/emblem dot on chest
      ball([0.052, 0.052, 0.02], red, { at: [0, 0.2, 0.238], detail: 12 }),
      // Belt
      ring(0.228, 0.03, leather, { at: [0, 0.055, 0], detail: 24 }),
      // Gold belt buckle
      box([0.09, 0.07, 0.04], gold, { at: [0, 0.055, 0.242], round: 0.015 }),
      cloak,
      head,
      armR,
      armL
    );

    return group(
      { name: "knight" },
      makeLeg("legR", -0.13),
      makeLeg("legL", 0.13),
      body
    );
  },

  clips: {
    idle: {
      seconds: 2.0,
      move: {
        body: {
          at: [
            [0, [0, 0, 0]],
            [0.5, [0, -0.018, 0]],
            [1, [0, 0, 0]],
          ],
          turn: [
            [0, [0, 0, 0]],
            [0.5, [2, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        head: {
          turn: [
            [0, [0, 0, 0]],
            [0.5, [-2, 4, 0]],
            [1, [0, 0, 0]],
          ],
        },
        plume: {
          turn: [
            [0, [0, 0, 0]],
            [0.35, [-6, 0, 3]],
            [0.7, [5, 0, -3]],
            [1, [0, 0, 0]],
          ],
        },
        cloak: {
          turn: [
            [0, [0, 0, 0]],
            [0.5, [5, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        armR: {
          turn: [
            [0, [0, 0, 0]],
            [0.5, [4, 0, -3]],
            [1, [0, 0, 0]],
          ],
        },
        armL: {
          turn: [
            [0, [0, 0, 0]],
            [0.5, [-3, 0, 3]],
            [1, [0, 0, 0]],
          ],
        },
      },
    },

    walk: {
      seconds: 0.9,
      move: {
        body: {
          at: [
            [0, [0, 0, 0]],
            [0.25, [0, 0.035, 0]],
            [0.5, [0, -0.01, 0]],
            [0.75, [0, 0.035, 0]],
            [1, [0, 0, 0]],
          ],
          turn: [
            [0, [4, 6, -3]],
            [0.25, [2, 0, 0]],
            [0.5, [4, -6, 3]],
            [0.75, [2, 0, 0]],
            [1, [4, 6, -3]],
          ],
        },
        legR: {
          turn: [
            [0, [-28, 0, 0]],
            [0.5, [28, 0, 0]],
            [1, [-28, 0, 0]],
          ],
        },
        legL: {
          turn: [
            [0, [28, 0, 0]],
            [0.5, [-28, 0, 0]],
            [1, [28, 0, 0]],
          ],
        },
        armR: {
          turn: [
            [0, [24, 0, 0]],
            [0.5, [-24, 0, 0]],
            [1, [24, 0, 0]],
          ],
        },
        armL: {
          turn: [
            [0, [-18, 0, 0]],
            [0.5, [18, 0, 0]],
            [1, [-18, 0, 0]],
          ],
        },
        cloak: {
          turn: [
            [0, [14, 0, 0]],
            [0.25, [24, 0, 0]],
            [0.5, [14, 0, 0]],
            [0.75, [24, 0, 0]],
            [1, [14, 0, 0]],
          ],
        },
        plume: {
          turn: [
            [0, [6, 0, 0]],
            [0.25, [-10, 0, 0]],
            [0.5, [6, 0, 0]],
            [0.75, [-10, 0, 0]],
            [1, [6, 0, 0]],
          ],
        },
      },
    },

    attack: {
      seconds: 0.8,
      loop: false,
      move: {
        body: {
          at: [
            [0, [0, 0, 0]],
            [0.3, [0, -0.02, -0.03]],
            [0.5, [0, -0.03, 0.06]],
            [0.72, [0, -0.01, 0.03]],
            [1, [0, 0, 0]],
          ],
          turn: [
            [0, [0, 0, 0]],
            [0.3, [-6, -24, 0]],
            [0.5, [14, 22, 0]],
            [0.72, [8, 10, 0]],
            [1, [0, 0, 0]],
          ],
        },
        armR: {
          turn: [
            [0, [0, 0, 0]],
            [0.3, [-115, 0, -20]],
            [0.5, [48, 15, 10]],
            [0.72, [28, 8, 5]],
            [1, [0, 0, 0]],
          ],
        },
        armL: {
          turn: [
            [0, [0, 0, 0]],
            [0.3, [-20, 12, 8]],
            [0.5, [-35, -18, 12]],
            [1, [0, 0, 0]],
          ],
        },
        head: {
          turn: [
            [0, [0, 0, 0]],
            [0.3, [4, 16, 0]],
            [0.5, [-8, -14, 0]],
            [1, [0, 0, 0]],
          ],
        },
        plume: {
          turn: [
            [0, [0, 0, 0]],
            [0.3, [14, 0, 0]],
            [0.52, [-18, 0, 0]],
            [0.75, [8, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        cloak: {
          turn: [
            [0, [0, 0, 0]],
            [0.3, [4, 0, 0]],
            [0.52, [28, 0, 0]],
            [0.75, [10, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
      },
    },

    cheer: {
      seconds: 1.2,
      move: {
        body: {
          at: [
            [0, [0, 0, 0]],
            [0.2, [0, -0.04, 0]],
            [0.45, [0, 0.14, 0]],
            [0.7, [0, -0.03, 0]],
            [0.85, [0, 0.06, 0]],
            [1, [0, 0, 0]],
          ],
          turn: [
            [0, [0, 0, 0]],
            [0.2, [6, 0, 0]],
            [0.45, [-6, 0, 0]],
            [0.7, [4, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        armR: {
          turn: [
            [0, [0, 0, 0]],
            [0.25, [-140, 0, -18]],
            [0.55, [-155, 0, -28]],
            [0.8, [-130, 0, -16]],
            [1, [0, 0, 0]],
          ],
        },
        armL: {
          turn: [
            [0, [0, 0, 0]],
            [0.25, [-130, 0, 18]],
            [0.55, [-145, 0, 26]],
            [0.8, [-120, 0, 14]],
            [1, [0, 0, 0]],
          ],
        },
        legR: {
          turn: [
            [0, [0, 0, 0]],
            [0.45, [-12, 0, -10]],
            [0.7, [0, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        legL: {
          turn: [
            [0, [0, 0, 0]],
            [0.45, [-12, 0, 10]],
            [0.7, [0, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        plume: {
          turn: [
            [0, [0, 0, 0]],
            [0.25, [10, 0, 0]],
            [0.5, [-16, 0, 0]],
            [0.75, [12, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
        cloak: {
          turn: [
            [0, [0, 0, 0]],
            [0.45, [30, 0, 0]],
            [0.7, [6, 0, 0]],
            [1, [0, 0, 0]],
          ],
        },
      },
    },
  },
};
