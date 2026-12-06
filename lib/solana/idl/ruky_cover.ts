/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/ruky_cover.json`.
 */
export type RukyCover = {
  "address": "HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw",
  "metadata": {
    "name": "rukyCover",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Automatic hedge that pays out when SOL moves against a perp position"
  },
  "instructions": [
    {
      "name": "buyHedge",
      "discriminator": [
        193,
        149,
        146,
        54,
        218,
        55,
        153,
        234
      ],
      "accounts": [
        {
          "name": "keeper",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "cover.owner",
                "account": "cover"
              },
              {
                "kind": "account",
                "path": "cover.cover_id",
                "account": "cover"
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "yesMint",
          "writable": true
        },
        {
          "name": "noMint",
          "writable": true
        },
        {
          "name": "marketVault",
          "writable": true
        },
        {
          "name": "vaultUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "collateralMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "coverYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "yesMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "coverNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "noMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "daoUsdc",
          "writable": true
        },
        {
          "name": "creatorUsdc",
          "writable": true
        },
        {
          "name": "pmAmmProgram",
          "address": "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amountIn",
          "type": "u64"
        },
        {
          "name": "minOut",
          "type": "u64"
        }
      ]
    },
    {
      "name": "claimAndRoll",
      "discriminator": [
        158,
        8,
        194,
        83,
        171,
        47,
        52,
        130
      ],
      "accounts": [
        {
          "name": "keeper",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "cover.owner",
                "account": "cover"
              },
              {
                "kind": "account",
                "path": "cover.cover_id",
                "account": "cover"
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "vaultUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "collateralMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "oldMarket"
        },
        {
          "name": "oldYesMint",
          "writable": true
        },
        {
          "name": "oldNoMint",
          "writable": true
        },
        {
          "name": "oldMarketVault",
          "writable": true
        },
        {
          "name": "coverOldYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "oldYesMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "coverOldNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "oldNoMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "newMarket",
          "writable": true
        },
        {
          "name": "newYesMint",
          "writable": true
        },
        {
          "name": "newNoMint",
          "writable": true
        },
        {
          "name": "newMarketVault",
          "writable": true
        },
        {
          "name": "coverNewYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "newYesMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "coverNewNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "newNoMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "daoUsdc",
          "writable": true
        },
        {
          "name": "creatorUsdc",
          "writable": true
        },
        {
          "name": "pmAmmProgram",
          "address": "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amountIn",
          "type": "u64"
        },
        {
          "name": "minOut",
          "type": "u64"
        }
      ]
    },
    {
      "name": "closeCover",
      "discriminator": [
        115,
        92,
        43,
        55,
        154,
        20,
        118,
        183
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "cover"
          ]
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "account",
                "path": "cover.cover_id",
                "account": "cover"
              }
            ]
          }
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "vaultUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "collateralMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "hedgeMarket",
          "optional": true
        },
        {
          "name": "coverYes",
          "writable": true,
          "optional": true
        },
        {
          "name": "coverNo",
          "writable": true,
          "optional": true
        },
        {
          "name": "ownerYes",
          "writable": true,
          "optional": true
        },
        {
          "name": "ownerNo",
          "writable": true,
          "optional": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "initConfig",
      "discriminator": [
        23,
        235,
        115,
        232,
        168,
        96,
        1,
        231
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "initConfigParams"
            }
          }
        }
      ]
    },
    {
      "name": "openCover",
      "discriminator": [
        254,
        170,
        50,
        9,
        155,
        9,
        178,
        82
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "params.cover_id"
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "vaultUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "collateralMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "openCoverParams"
            }
          }
        },
        {
          "name": "budget",
          "type": "u64"
        }
      ]
    },
    {
      "name": "setPaused",
      "discriminator": [
        91,
        60,
        125,
        192,
        176,
        225,
        166,
        218
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "paused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "settleHedge",
      "discriminator": [
        65,
        173,
        230,
        134,
        36,
        99,
        220,
        194
      ],
      "accounts": [
        {
          "name": "keeper",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "cover.owner",
                "account": "cover"
              },
              {
                "kind": "account",
                "path": "cover.cover_id",
                "account": "cover"
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "vaultUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "collateralMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "oldMarket"
        },
        {
          "name": "oldYesMint",
          "writable": true
        },
        {
          "name": "oldNoMint",
          "writable": true
        },
        {
          "name": "oldMarketVault",
          "writable": true
        },
        {
          "name": "coverOldYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "oldYesMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "coverOldNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "cover"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "oldNoMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "pmAmmProgram",
          "address": "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "updateConfig",
      "discriminator": [
        29,
        158,
        252,
        191,
        10,
        83,
        219,
        99
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "keeper",
          "type": "pubkey"
        },
        {
          "name": "marketAuthority",
          "type": "pubkey"
        },
        {
          "name": "allowTestPeriods",
          "type": "bool"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "cover",
      "discriminator": [
        104,
        157,
        160,
        193,
        104,
        133,
        228,
        74
      ]
    },
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    }
  ],
  "events": [
    {
      "name": "coverClosed",
      "discriminator": [
        117,
        54,
        215,
        90,
        107,
        161,
        110,
        124
      ]
    },
    {
      "name": "coverOpened",
      "discriminator": [
        85,
        234,
        44,
        208,
        232,
        6,
        209,
        128
      ]
    },
    {
      "name": "hedgeBought",
      "discriminator": [
        146,
        134,
        19,
        225,
        250,
        97,
        151,
        180
      ]
    },
    {
      "name": "hedgeSettled",
      "discriminator": [
        50,
        5,
        5,
        78,
        82,
        95,
        183,
        226
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "marketAlreadyResolved"
    },
    {
      "code": 6001,
      "name": "marketNotResolved"
    },
    {
      "code": 6002,
      "name": "marketExpired"
    },
    {
      "code": 6003,
      "name": "marketNotExpired"
    },
    {
      "code": 6004,
      "name": "insufficientLiquidity"
    },
    {
      "code": 6005,
      "name": "insufficientOutput"
    },
    {
      "code": 6006,
      "name": "insufficientBalance"
    },
    {
      "code": 6007,
      "name": "slippageExceeded"
    },
    {
      "code": 6008,
      "name": "unauthorized"
    },
    {
      "code": 6009,
      "name": "invalidPrice"
    },
    {
      "code": 6010,
      "name": "mathOverflow"
    },
    {
      "code": 6011,
      "name": "noResidualsToClaim"
    },
    {
      "code": 6012,
      "name": "invalidDuration"
    },
    {
      "code": 6013,
      "name": "invalidBudget"
    },
    {
      "code": 6014,
      "name": "invalidWinningMint"
    },
    {
      "code": 6015,
      "name": "insufficientVault"
    },
    {
      "code": 6016,
      "name": "invalidName"
    },
    {
      "code": 6017,
      "name": "invalidLegCount"
    },
    {
      "code": 6018,
      "name": "invalidLegIndex"
    },
    {
      "code": 6019,
      "name": "legAlreadyAttached"
    },
    {
      "code": 6020,
      "name": "legMismatch"
    },
    {
      "code": 6021,
      "name": "groupAlreadyResolved"
    },
    {
      "code": 6022,
      "name": "groupNotResolved"
    },
    {
      "code": 6023,
      "name": "groupNotExpired"
    },
    {
      "code": 6024,
      "name": "groupIncomplete"
    },
    {
      "code": 6025,
      "name": "legEndTsMismatch"
    },
    {
      "code": 6026,
      "name": "legMustCascadeResolve"
    },
    {
      "code": 6027,
      "name": "groupCancelTooEarly"
    },
    {
      "code": 6028,
      "name": "vaultAlreadyLaunched"
    },
    {
      "code": 6029,
      "name": "vaultNotLaunched"
    },
    {
      "code": 6030,
      "name": "commitPhaseClosed"
    },
    {
      "code": 6031,
      "name": "commitPhaseNotEnded"
    },
    {
      "code": 6032,
      "name": "commitTooSmall"
    },
    {
      "code": 6033,
      "name": "vaultBelowMinTotal"
    },
    {
      "code": 6034,
      "name": "invalidCommitDuration"
    },
    {
      "code": 6035,
      "name": "invalidMarketDuration"
    },
    {
      "code": 6036,
      "name": "alreadyClaimed"
    },
    {
      "code": 6037,
      "name": "refundNotAvailable"
    },
    {
      "code": 6038,
      "name": "noCommitFunds"
    },
    {
      "code": 6039,
      "name": "vaultGroupLegOutOfBounds"
    },
    {
      "code": 6040,
      "name": "vaultGroupLegAlreadyLaunched"
    },
    {
      "code": 6041,
      "name": "vaultGroupNotAllLegsLaunched"
    },
    {
      "code": 6042,
      "name": "vaultGroupInsufficientLegShare"
    },
    {
      "code": 6043,
      "name": "vaultGroupNotInitialized"
    },
    {
      "code": 6044,
      "name": "invalidLegName"
    },
    {
      "code": 6045,
      "name": "invalidMarket"
    },
    {
      "code": 6046,
      "name": "invalidVault"
    },
    {
      "code": 6047,
      "name": "betVaultInvalidOdds"
    },
    {
      "code": 6048,
      "name": "notOnAllowlist"
    },
    {
      "code": 6049,
      "name": "allowlistTooLong"
    },
    {
      "code": 6050,
      "name": "invalidLpBps"
    },
    {
      "code": 6051,
      "name": "betVaultNotSettled"
    },
    {
      "code": 6052,
      "name": "betVaultAlreadySettled"
    },
    {
      "code": 6053,
      "name": "invalidVoidGrace"
    },
    {
      "code": 6054,
      "name": "voidTooEarly"
    }
  ],
  "types": [
    {
      "name": "config",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "keeper",
            "type": "pubkey"
          },
          {
            "name": "pmAmmProgram",
            "type": "pubkey"
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "marketAuthority",
            "docs": [
              "Only markets created by this authority may be bought."
            ],
            "type": "pubkey"
          },
          {
            "name": "paused",
            "type": "bool"
          },
          {
            "name": "allowTestPeriods",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "cover",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "coverId",
            "type": "u64"
          },
          {
            "name": "side",
            "type": {
              "defined": {
                "name": "positionSide"
              }
            }
          },
          {
            "name": "size",
            "docs": [
              "Notional in mUSDC base units (6 dp)."
            ],
            "type": "u64"
          },
          {
            "name": "entryPrice",
            "docs": [
              "Entry price, 6 dp."
            ],
            "type": "u64"
          },
          {
            "name": "coverBps",
            "docs": [
              "Share of the reference loss to protect, 2500..=10000 bps."
            ],
            "type": "u16"
          },
          {
            "name": "periodSecs",
            "type": "u32"
          },
          {
            "name": "periodsTotal",
            "type": "u16"
          },
          {
            "name": "periodsDone",
            "docs": [
              "Periods whose hedge has been bought."
            ],
            "type": "u16"
          },
          {
            "name": "perPeriodCap",
            "type": "u64"
          },
          {
            "name": "budget",
            "type": "u64"
          },
          {
            "name": "budgetLeft",
            "type": "u64"
          },
          {
            "name": "currentMarket",
            "docs": [
              "Market of the open hedge; `Pubkey::default()` when none is open."
            ],
            "type": "pubkey"
          },
          {
            "name": "hedgeTokens",
            "type": "u64"
          },
          {
            "name": "totalPremium",
            "type": "u64"
          },
          {
            "name": "totalPayout",
            "type": "u64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "coverStatus"
              }
            }
          },
          {
            "name": "openedTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "coverClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "refunded",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "coverOpened",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "budget",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "coverStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "exhausted"
          }
        ]
      }
    },
    {
      "name": "hedgeBought",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "buysYes",
            "type": "bool"
          },
          {
            "name": "spent",
            "type": "u64"
          },
          {
            "name": "tokens",
            "type": "u64"
          },
          {
            "name": "period",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "hedgeSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "initConfigParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "keeper",
            "type": "pubkey"
          },
          {
            "name": "pmAmmProgram",
            "type": "pubkey"
          },
          {
            "name": "marketAuthority",
            "type": "pubkey"
          },
          {
            "name": "allowTestPeriods",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "market",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u64"
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "yesMint",
            "type": "pubkey"
          },
          {
            "name": "noMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "endTs",
            "type": "i64"
          },
          {
            "name": "lZero",
            "type": "u128"
          },
          {
            "name": "reserveYes",
            "type": "u128"
          },
          {
            "name": "reserveNo",
            "type": "u128"
          },
          {
            "name": "lastAccrualTs",
            "type": "i64"
          },
          {
            "name": "cumYesPerShare",
            "type": "u128"
          },
          {
            "name": "cumNoPerShare",
            "type": "u128"
          },
          {
            "name": "totalYesDistributed",
            "type": "u64"
          },
          {
            "name": "totalNoDistributed",
            "type": "u64"
          },
          {
            "name": "totalLpShares",
            "type": "u128"
          },
          {
            "name": "resolved",
            "type": "bool"
          },
          {
            "name": "winningSide",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "name",
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          },
          {
            "name": "initialPriceBps",
            "type": "u16"
          },
          {
            "name": "group",
            "type": "pubkey"
          },
          {
            "name": "unclaimedExcessYes",
            "type": "u64"
          },
          {
            "name": "unclaimedExcessNo",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "openCoverParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "coverId",
            "type": "u64"
          },
          {
            "name": "side",
            "type": {
              "defined": {
                "name": "positionSide"
              }
            }
          },
          {
            "name": "size",
            "type": "u64"
          },
          {
            "name": "entryPrice",
            "type": "u64"
          },
          {
            "name": "coverBps",
            "type": "u16"
          },
          {
            "name": "periodSecs",
            "type": "u32"
          },
          {
            "name": "periodsTotal",
            "type": "u16"
          },
          {
            "name": "perPeriodCap",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "positionSide",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "long"
          },
          {
            "name": "short"
          }
        ]
      }
    }
  ]
};
