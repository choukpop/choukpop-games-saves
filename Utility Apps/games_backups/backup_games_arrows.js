/**
 * ============================================================================
 * 📖 GUIA DE USO DO DATABASE.JSON
 * ============================================================================
 * 
 * Este script lê as configurações do ficheiro `database.json`.
 * Sempre que quiseres adicionar um jogo novo ou alterar um caminho, 
 * só precisas de editar o JSON. O código JavaScript não precisa de ser alterado!
 * 
 * Estrutura: JOGO  →  "sources" (pastas de origem)  →  "items" (pastas/ficheiros)
 * 
 * ----------------------------------------------------------------------------
 * 🔍 O QUE SIGNIFICA CADA VARIÁVEL (NÍVEL DO JOGO)
 * ----------------------------------------------------------------------------
 * 
 * (Já não há IDs: escolhes o jogo com as setas ↑ ↓ e Enter. A ordem do menu é
 *  a ordem em que os jogos estão no JSON. Se ainda tiveres "id" nalgum jogo,
 *  é simplesmente ignorado.)
 * 
 * "name": 
 *   O nome que vai aparecer no menu do terminal.
 * 
 * "folderName": 
 *   A pasta base do jogo dentro do repositório de backups (Modo Normal).
 *   Ex: "Single Player Games/Story/Hogwarts Legacy".
 * 
 * "isMod": 
 *   (Opcional) Se for `true`, o jogo inteiro é tratado como um Mod. 
 *   Ele vai para a pasta de Mods (MODS_BASE_PATH) em vez do GitHub.
 * 
 * "lastWorkingPatch":
 *   (Opcional, útil em "mods_configs") A versão/patch do jogo em que os mods
 *   funcionaram pela última vez. Escreve SEMPRE como texto, entre aspas
 *   (ex: "1.7.3"), porque versões como 1.7.30 ou "v0.1.5.2" não são números.
 *   É só informativo: aparece no menu como [PATCH 1.7.3], na mesma tabela
 *   que [MODS] [CONFIGS], e não muda cópias.
 *   Jogos sem esta key simplesmente não mostram nada.
 * 
 * "sources": 
 *   Uma lista (array) com as pastas de ORIGEM do jogo. Cada elemento da lista
 *   tem o seu próprio "saveBase" e a sua própria lista de "items".
 *   Podes ter 1, 2 ou 10 sources, conforme o jogo precisar. A ordem da lista
 *   é a ordem em que aparecem no terminal.
 * 
 * "categories":
 *   (Opcional, só em "mods_configs") O que o jogo tem: "mods", "configs" ou
 *   os dois (ex: ["mods", "configs"]). Aparece como etiqueta no menu.
 *   É só informativo: não muda pastas nem cópias.
 *
 * ----------------------------------------------------------------------------
 * 📍 O QUE SIGNIFICA CADA VARIÁVEL (NÍVEL DO SOURCE)
 * ----------------------------------------------------------------------------
 * 
 * "saveBase": 
 *   A pasta de origem onde estes items estão no teu PC.
 *   *Dica:* Podes usar `%USERPROFILE%` e o script substitui automaticamente.
 * 
 * "items": 
 *   Uma lista (array) com as pastas e ficheiros específicos que queres copiar
 *   a partir deste "saveBase".
 * 
 * ----------------------------------------------------------------------------
 * 📦 O QUE SIGNIFICA CADA VARIÁVEL (NÍVEL DO ITEM)
 * ----------------------------------------------------------------------------
 * 
 * "type": 
 *   Diz ao script se é uma pasta ("folder") ou um ficheiro ("file").
 * 
 * "targetPath": 
 *   O caminho da pasta/ficheiro dentro do "saveBase" do source. 
 * 
 * "subFolder": 
 *   (Opcional) Coloca o item dentro de uma subpasta específica 
 *   (ex: "MODS", "CONFIGS"). Útil para separar saves de configs.
 * 
 * "isMod": 
 *   (Opcional) Usado APENAS neste item. Sobrepõe o "isMod" do jogo. 
 *   Se for `true`, este item vai para a pasta de Mods, mesmo que o jogo 
 *   principal seja um save normal.
 * 
 * "displayName": 
 *   (Opcional) Nome bonito mostrado SÓ na consola (ex: "Back Door Connection"
 *   em vez de "BackDoorConnection-1694287894"). NUNCA altera pastas, cópias
 *   ou deletes. Se não existir, aparece o nome real da pasta/ficheiro.
 * 
 * ----------------------------------------------------------------------------
 * 💡 EXEMPLO PRÁTICO: O JOGO "VALHEIM" (TODOS OS CENÁRIOS)
 * ----------------------------------------------------------------------------
 * 
 * Este exemplo mostra como lidar com saves normais e configs de mods
 * (duas origens diferentes) num só jogo.
 * 
 * {
 *     "name": "Valheim",
 *     "folderName": "Single Player Games/Survival/Valheim", // Destino padrão (Saves)
 *     "isMod": false, // O jogo principal é um save normal
 *     
 *     "sources": [
 *         // SOURCE 1: os saves (vão para a pasta de saves padrão)
 *         {
 *             "saveBase": "C:/Users/ChouKpop/AppData/LocalLow",
 *             "items": [
 *                 { "type": "folder", "targetPath": "IronGate/Valheim/characters_local" },
 *                 { "type": "folder", "targetPath": "IronGate/Valheim/worlds_local", "displayName": "Worlds" }
 *             ]
 *         },
 *         
 *         // SOURCE 2: origem diferente + destino de Mod + subpasta
 *         {
 *             "saveBase": "C:/Users/ChouKpop/AppData/Roaming/r2modmanPlus-local/Valheim/profiles/Modpack ChouKpop/BepInEx",
 *             "items": [
 *                 // "isMod": true força este item a ir para a pasta de Mods
 *                 // "subFolder": dentro da pasta do jogo, coloca numa subpasta CONFIGS
 *                 { "type": "folder", "targetPath": "config", "isMod": true, "subFolder": "CONFIGS" }
 *             ]
 *         }
 *     ]
 * }
 * 
 * ----------------------------------------------------------------------------
 * 🗂️  CATEGORIAS DO DATABASE
 * ----------------------------------------------------------------------------
 *
 * O database.json tem duas listas:
 *
 * "games":
 *   Saves normais dos jogos.
 *
 * "mods_configs":
 *   Jogos que são apenas mods/configs (ex: "Palworld Mods").
 *   Têm o seu próprio menu (e o de instalação), separado da lista "games".
 *
 * Um jogo pode estar em "games" (o save) e outro objeto com o mesmo nome
 * em "mods_configs" (os mods desse jogo) — como o Palworld.
 *
 * ----------------------------------------------------------------------------
 * ⌨️  COMO NAVEGAR NOS MENUS
 * ----------------------------------------------------------------------------
 *
 *   ↑ / ↓             mover (do fim volta ao início)
 *   Home / End        ir para o primeiro / último
 *   Enter             escolher
 *   Esc / Backspace   voltar (no menu principal fecha o programa)
 *   Ctrl+C            fecha o programa
 *
 * ----------------------------------------------------------------------------
 * 📥 INSTALAR MODS / CONFIGS (opção 3 do menu)
 * ----------------------------------------------------------------------------
 *
 * Usa as mesmas entradas de "mods_configs", no sentido inverso:
 *   MODS_BASE_PATH/folderName/subFolder/targetPath  →  saveBase/targetPath
 *
 * Só copia o que é novo ou diferente. NUNCA apaga nada na pasta do jogo.
 */

'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const util = require('util')
const readline = require('readline')
const { exec } = require('child_process')

const CONFIG = {
    // DEV_MODE = true -> "dry run": the script runs EVERYTHING (menus, checks, comparisons, progress)
    // but never creates, changes, moves or deletes any file or folder. Missing source folders
    // don't stop the script either. Use it to test with games that are not installed on this PC.
    // Off by default, turn it on with: node backup_games.js --dev
    DEV_MODE: process.argv.includes('--dev'),

    GITHUB_BASE_PATH: `D:/Bibliotecas/Others/GitHub/choukpop-games-saves`,
    MODS_BASE_PATH: `D:/Bibliotecas/Others/Jogos`,
    TEST_MODE: false,
    // true = "Install" doesn't check if the game folder exists: it creates the missing folders and copies the files
    SKIP_GAME_FOLDER_CHECK: false,
    TEST_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups`,
    TEST_MODS_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups/mods_configs`,
    // TEST_MODE: "Install" writes here instead of the real game folders
    TEST_INSTALL_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups/installed`
}

// Sync (ADD mode) settings
const HASH_CHUNK_SIZE = 4 * 1024 * 1024 // 4 MB per read, so big .ucas/.pak files never fill the RAM
const MTIME_TOLERANCE_MS = 2000 // some filesystems (FAT/exFAT) only store mtime with 2s precision

const c = (hex, text) => process.stdout.isTTY ? util.styleText(hex, text) : text

// CHANGE COLORS
const boldColorText = text => c('#ffffff', text)
// CHANGE COLORS
const greenText = text => c('#4caf50', text)
// CHANGE COLORS
const redText = text => c('#f44336', text)
// CHANGE COLORS
const dimText = text => c('#888888', text)
// CHANGE COLORS
const cyanText = text => c('#00bcd4', text)
// CHANGE COLORS
const yellowText = text => c('#ffeb3b', text)
// CHANGE COLORS
const purpleText = text => c('#9c27b0', text)

// Allows comments (// and /* */) and trailing commas in database.json (JSONC).
// It is string-aware, so "C:/path" or "http://..." inside strings are never touched.
// Comments and trailing commas are replaced by spaces, so error line numbers stay correct.
function parseJsonWithComments(text) {
    const outputChars = []
    let insideString = false
    let index = 0

    if (text.charCodeAt(0) === 0xFEFF) index++ // skip BOM

    while (index < text.length) {
        const currentChar = text[index]
        const nextChar = text[index + 1]

        if (insideString) {
            outputChars.push(currentChar)
            if (currentChar === '\\' && nextChar !== undefined) {
                outputChars.push(nextChar)
                index += 2
                continue
            }
            if (currentChar === '"') insideString = false
            index++
            continue
        }

        if (currentChar === '"') {
            insideString = true
            outputChars.push(currentChar)
            index++
            continue
        }

        // Line comment: blank everything until the end of the line
        if (currentChar === '/' && nextChar === '/') {
            while (index < text.length && text[index] !== '\n' && text[index] !== '\r') {
                outputChars.push(' ')
                index++
            }
            continue
        }

        // Block comment: blank everything (keeping line breaks) until */
        if (currentChar === '/' && nextChar === '*') {
            const endIndex = text.indexOf('*/', index + 2)
            const commentEnd = endIndex === -1 ? text.length : endIndex + 2
            while (index < commentEnd) {
                const isLineBreak = text[index] === '\n' || text[index] === '\r'
                outputChars.push(isLineBreak ? text[index] : ' ')
                index++
            }
            continue
        }

        // Trailing comma: remove the last comma before a closing } or ]
        if (currentChar === '}' || currentChar === ']') {
            let lookBackIndex = outputChars.length - 1
            while (lookBackIndex >= 0 && /\s/.test(outputChars[lookBackIndex])) lookBackIndex--
            if (lookBackIndex >= 0 && outputChars[lookBackIndex] === ',') outputChars[lookBackIndex] = ' '
        }

        outputChars.push(currentChar)
        index++
    }

    return JSON.parse(outputChars.join(''))
}

const dbPath = path.join(__dirname, 'database.json')
const parsedDb = parseJsonWithComments(fs.readFileSync(dbPath, 'utf8'))

function failDatabase(message) {
    // CHANGE COLORS
    console.error(redText(`\n[DATABASE ERROR] ${message}\n`))
    process.exit(1)
}

function resolveSaveBase(saveBase) {
    return saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
}

// Tags shown in the menu, each one always in its own column
const CATEGORY_TAGS = [
    // CHANGE COLORS
    { key: 'mods', label: '[MODS]', color: purpleText },
    // CHANGE COLORS
    { key: 'configs', label: '[CONFIGS]', color: yellowText }
]

function formatCategoryTags(game) {
    return CATEGORY_TAGS
        .map(tag => game.categories.includes(tag.key) ? tag.color(tag.label) : ' '.repeat(tag.label.length))
        .join(' ')
}

// Validates one game and builds:
//  - game.sources: the sources with the resolved saveBase
//  - game.items:   all items of all sources in one flat list (same order as the JSON),
//                  each one knowing its own source (sourceSaveBase / sourceIndex)
function normalizeGame(game) {
    const gameLabel = `Game "${game.name}"`

    if (game.saveBase !== undefined || game.items !== undefined) {
        failDatabase(`${gameLabel} still uses the old format ("saveBase"/"items" at game level). Move them into "sources": [ { "saveBase": "...", "items": [ ... ] } ].`)
    }
    if (!Array.isArray(game.sources) || game.sources.length === 0) {
        failDatabase(`${gameLabel} needs a "sources" list with at least one source.`)
    }

    const sources = []
    const items = []

    game.sources.forEach((source, sourceIndex) => {
        const sourceLabel = `${gameLabel}, source #${sourceIndex + 1}`

        if (typeof source.saveBase !== 'string' || source.saveBase === '') {
            failDatabase(`${sourceLabel} needs a "saveBase".`)
        }
        if (!Array.isArray(source.items) || source.items.length === 0) {
            failDatabase(`${sourceLabel} needs an "items" list with at least one item.`)
        }

        const sourceSaveBase = resolveSaveBase(source.saveBase)
        sources.push({ ...source, saveBase: sourceSaveBase })

        source.items.forEach((item, itemIndex) => {
            if (item.saveBase !== undefined) {
                failDatabase(`${sourceLabel}, item #${itemIndex + 1}: "saveBase" inside an item is no longer supported. Create another source with that "saveBase" instead.`)
            }
            items.push({ ...item, sourceSaveBase, sourceIndex })
        })
    })

    // "categories" accepts a string or an array; it is always stored as an array
    const categories = [].concat(game.categories || []).map(category => String(category).toLowerCase())
    const unknownCategory = categories.find(category => !CATEGORY_TAGS.some(tag => tag.key === category))
    if (unknownCategory !== undefined) {
        failDatabase(`${gameLabel}: unknown category "${unknownCategory}". Use "mods" and/or "configs".`)
    }

    // "lastWorkingPatch" is optional, but when it exists it must be text (a number like 1.7.30 would lose its last zero)
    if (game.lastWorkingPatch !== undefined && (typeof game.lastWorkingPatch !== 'string' || game.lastWorkingPatch.trim() === '')) {
        failDatabase(`${gameLabel}: "lastWorkingPatch" must be a text with quotes, like "1.7.3".`)
    }

    return { ...game, categories, sources, items }
}

// The order of the menus is the order of the JSON (an old "id" inside a game is just ignored)
const database = [
    ...(parsedDb.games || []).map(game => normalizeGame({ ...game, _category: 'games' })),
    ...(parsedDb.mods_configs || []).map(game => normalizeGame({ ...game, _category: 'mods_configs' }))
]

// Always used right after a title: an empty line, then the banner (nothing is printed if DEV_MODE is off)
function printDevBanner() {
    if (!CONFIG.DEV_MODE) return
    console.log('')
    // CHANGE COLORS
    console.log(yellowText('[DEV MODE] Nothing is created, changed, moved or deleted.'))
}

function printSectionTitle(title) {
    // CHANGE COLORS
    console.log(dimText('// =========================================='))
    // CHANGE COLORS
    console.log(dimText('// ') + purpleText(title))
    // CHANGE COLORS
    console.log(dimText('// =========================================='))
    printDevBanner()
    console.log('')
}

function askText(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    return new Promise(resolve => rl.question(question, answer => { rl.close(); resolve(answer.trim()) }))
}

function askYesNoKey(questionText, defaultAnswer = 'y') {
    return new Promise(resolve => {
        const linesCount = questionText.split('\n').length
        const hint = defaultAnswer === 'y' ? '[Y/n]' : '[y/N]'
        // CHANGE COLORS
        process.stdout.write(questionText + ' ' + dimText(hint) + ' ')

        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()

        const onKey = ch => {
            const key = ch.toLowerCase()
            if (ch === '\x03') { process.stdout.write('\n'); process.exit(130) }

            if (ch === '\r' || ch === '\n' || key === 'y' || key === 'n') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()

                const answer = (ch === '\r' || ch === '\n') ? defaultAnswer : key
                let clearCode = linesCount > 1 ? `\x1b[${linesCount - 1}A\r\x1b[J` : '\r\x1b[K'
                const newLines = questionText.split('\n')
                // CHANGE COLORS
                const answerText = answer === 'y' ? greenText('y') : redText('n')
                // CHANGE COLORS
                const answerLine = newLines.pop() + ' ' + dimText(hint) + ' ' + answerText
                const finalText = [...newLines, answerLine].join('\n')

                process.stdout.write(clearCode + finalText + '\n')
                resolve(answer === 'y')
            }
        }
        process.stdin.on('data', onKey)
    })
}

function checkIfItemHasContent(itemPath, itemType) {
    if (!fs.existsSync(itemPath)) return false;
    if (itemType === 'file') return true;

    try {
        const files = fs.readdirSync(itemPath);
        if (files.length === 0) return false;
        for (const file of files) {
            const fullPath = path.join(itemPath, file);
            const stat = fs.statSync(fullPath);
            if (stat.isFile()) return true;
            if (stat.isDirectory() && checkIfItemHasContent(fullPath, 'folder')) return true;
        }
        return false;
    } catch (e) {
        return false;
    }
}

// Path as shown in the console: Windows style (backslashes), never used to touch the disk
function toDisplayPath(somePath) {
    return path.normalize(somePath).replace(/\//g, '\\')
}

function getItemPaths(game, item) {
    const sourcePath = path.resolve(item.sourceSaveBase, item.targetPath)
    const itemName = path.basename(sourcePath)
    // Console-only name (optional "displayName" of the item). NEVER used for paths, copy or delete.
    const displayName = item.displayName || itemName

    const isModItem = item.isMod !== undefined ? item.isMod : game.isMod

    let baseDest;
    if (CONFIG.TEST_MODE) {
        baseDest = isModItem ? CONFIG.TEST_MODS_BASE_PATH : CONFIG.TEST_BASE_PATH;
    } else {
        baseDest = isModItem ? CONFIG.MODS_BASE_PATH : CONFIG.GITHUB_BASE_PATH;
    }

    const gameFolder = game.folderName || game.name

    let repoBase = path.normalize(path.join(baseDest, gameFolder))

    if (item.subFolder) {
        repoBase = path.normalize(path.join(repoBase, item.subFolder))
    }

    const destPath = path.normalize(path.join(repoBase, item.targetPath))

    return { sourcePath, destPath, itemName, displayName, repoBase }
}

function printMainTitle(subtitle) {
    // CHANGE COLORS
    console.log(dimText('==========================================='))
    // CHANGE COLORS
    console.log(purpleText('              GAMES MANAGER'))
    // CHANGE COLORS
    console.log(dimText('==========================================='))
    // DEV banner below the title, same layout as in printSectionTitle
    printDevBanner()
    console.log('')

    if (subtitle) {
        // CHANGE COLORS
        console.log(boldColorText(subtitle))
        console.log('')
    }
}

// Subtitle shown in each submenu
const MENU_SUBTITLES = {
    saves: 'Backup Games',
    mods: 'Backup Mods / Configs',
    install: 'Install Mods / Configs'
}

// ----------------------------------------------------------------------------
// MENUS WITH THE ARROW KEYS
// ----------------------------------------------------------------------------

// Keys sent by the terminal (raw mode)
const KEYS_UP = ['\x1b[A', '\x1bOA']
const KEYS_DOWN = ['\x1b[B', '\x1bOB']
const KEYS_FIRST = ['\x1b[H', '\x1bOH', '\x1b[1~']
const KEYS_LAST = ['\x1b[F', '\x1bOF', '\x1b[4~']
const KEYS_ENTER = ['\r', '\n']
const KEYS_BACK = ['\x1b', '\x7f', '\b']
// Splits what the terminal sent in one go into single keys (holding an arrow key can send several at once)
const KEY_PATTERN = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|[\s\S]/g
// Screen rows used by the titles and the hint: a list taller than the window scrolls instead of overflowing
const SCREEN_ROWS_RESERVED = 14

const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'

// Lets the person choose one option with the arrow keys.
//  drawScreen:   clears the screen and prints the titles (called again on every key)
//  options:      the list to choose from
//  renderOption: (option, isSelected) => the text of one row
//  hintText:     printed under the list
// Up/Down move (wrapping around), Home/End jump, Enter confirms, Esc/Backspace goes back.
// Returns the chosen option, or null when the person goes back.
function askChoiceWithArrows({ drawScreen, options, renderOption, hintText }) {
    return new Promise(resolve => {
        let selectedIndex = 0
        let firstVisibleIndex = 0

        const drawEverything = () => {
            const maxVisibleOptions = Math.max(5, (process.stdout.rows || 30) - SCREEN_ROWS_RESERVED)

            // Keeps the selected row inside the visible part of the list
            if (selectedIndex < firstVisibleIndex) firstVisibleIndex = selectedIndex
            if (selectedIndex >= firstVisibleIndex + maxVisibleOptions) firstVisibleIndex = selectedIndex - maxVisibleOptions + 1
            const endVisibleIndex = Math.min(options.length, firstVisibleIndex + maxVisibleOptions)

            drawScreen()

            if (firstVisibleIndex > 0) {
                // CHANGE COLORS
                console.log(dimText(`  ... ${firstVisibleIndex} more above`))
            }
            for (let optionIndex = firstVisibleIndex; optionIndex < endVisibleIndex; optionIndex++) {
                console.log(renderOption(options[optionIndex], optionIndex === selectedIndex))
            }
            if (endVisibleIndex < options.length) {
                // CHANGE COLORS
                console.log(dimText(`  ... ${options.length - endVisibleIndex} more below`))
            }

            console.log('')
            console.log(hintText)
        }

        const finish = chosenOption => {
            process.stdin.removeListener('data', onKeyPress)
            process.stdin.setRawMode(false)
            process.stdin.pause()
            process.stdout.write(SHOW_CURSOR)
            resolve(chosenOption)
        }

        const onKeyPress = receivedText => {
            for (const keyText of receivedText.match(KEY_PATTERN)) {
                if (keyText === '\x03') {
                    process.stdout.write(SHOW_CURSOR + '\n')
                    process.exit(130)
                }

                if (KEYS_UP.includes(keyText)) {
                    selectedIndex = (selectedIndex - 1 + options.length) % options.length
                    drawEverything()
                } else if (KEYS_DOWN.includes(keyText)) {
                    selectedIndex = (selectedIndex + 1) % options.length
                    drawEverything()
                } else if (KEYS_FIRST.includes(keyText)) {
                    selectedIndex = 0
                    drawEverything()
                } else if (KEYS_LAST.includes(keyText)) {
                    selectedIndex = options.length - 1
                    drawEverything()
                } else if (KEYS_ENTER.includes(keyText)) {
                    finish(options[selectedIndex])
                    return
                } else if (KEYS_BACK.includes(keyText)) {
                    finish(null)
                    return
                }
            }
        }

        process.stdout.write(HIDE_CURSOR)
        drawEverything()

        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()
        process.stdin.on('data', onKeyPress)
    })
}

// Returns 'saves', 'mods', 'install' or null (exit)
async function askMainMenu() {
    const options = [
        { mode: 'saves', label: 'Save Backups' },
        { mode: 'mods', label: 'Mods / Configs' },
        { mode: 'install', label: 'Install Mods / Configs' }
    ]

    const drawScreen = () => {
        console.clear()
        printMainTitle()
    }

    const renderOption = (option, isSelected) => {
        // CHANGE COLORS
        return isSelected ? `${cyanText('>')} ${cyanText(option.label)}` : `  ${option.label}`
    }

    // CHANGE COLORS
    const hintText = yellowText('Choose an option') + '\n' + dimText('Up/Down = move | Enter = select | Esc = exit')

    const chosenOption = await askChoiceWithArrows({ drawScreen, options, renderOption, hintText })
    return chosenOption ? chosenOption.mode : null
}

// "[PATCH 1.7.3]" for games with "lastWorkingPatch", empty text for the others
function getPatchLabel(game) {
    return game.lastWorkingPatch ? `[PATCH ${game.lastWorkingPatch.trim()}]` : ''
}

// mode = 'saves' (games), 'mods' or 'install' (both list mods/configs). Returns null to go back.
async function askGame(mode) {
    const maxNameLength = database.reduce((max, game) => Math.max(max, game.name.length), 0)
    const paddingWidth = Math.max(maxNameLength + 2, 25)
    const category = mode === 'saves' ? 'games' : 'mods_configs'
    const sectionTitle = mode === 'saves' ? 'GAMES' : 'MODS / CONFIGS'
    const actionText = mode === 'install' ? 'install' : 'back up'
    const list = database.filter(game => game._category === category)
    const patchColumnWidth = list.reduce((max, game) => Math.max(max, getPatchLabel(game).length), 0)

    const drawScreen = () => {
        console.clear()
        // CHANGE COLORS
        printMainTitle(purpleText(MENU_SUBTITLES[mode]))
        // CHANGE COLORS
        console.log(yellowText(`[${sectionTitle}]`))
    }

    if (list.length === 0) {
        drawScreen()
        // CHANGE COLORS
        console.log(dimText('No games in this list.'))
        // CHANGE COLORS
        await askText(dimText('\nPress enter to go back...'))
        return null
    }

    const renderGame = (game, isSelected) => {
        const itemCount = game.items.length
        const itemText = itemCount === 1 ? '1 item' : `${itemCount} items`
        const paddedName = game.name.padEnd(paddingWidth, ' ')
        const categoryTags = category === 'mods_configs' ? formatCategoryTags(game) : ''
        const patchLabel = getPatchLabel(game)
        // The patch is its own column (after [MODS] [CONFIGS]), padded so "(N items)" stays aligned
        // CHANGE COLORS
        const patchColumn = patchColumnWidth > 0 ? ` ${greenText(patchLabel)}${' '.repeat(patchColumnWidth - patchLabel.length)}` : ''
        const tags = categoryTags + patchColumn
        const tagsWithSpacing = tags === '' ? '' : `${tags}   `

        // CHANGE COLORS
        const pointerText = isSelected ? cyanText('>') : ' '
        // CHANGE COLORS
        const nameText = isSelected ? cyanText(paddedName) : paddedName

        // CHANGE COLORS
        return `${pointerText} ${nameText} ${tagsWithSpacing}${dimText(`(${itemText})`)}`
    }

    // CHANGE COLORS
    const hintText = yellowText(`Choose the game to ${actionText}`) + '\n' + dimText('Up/Down = move | Enter = select | Esc = back')

    return askChoiceWithArrows({ drawScreen, options: list, renderOption: renderGame, hintText })
}

async function checkGameFolder(game) {
    console.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    console.log(yellowText('[GAME SAVE FOLDERS]'))

    let allExist = true

    let previousSourceIndex = -1

    for (const item of game.items) {
        // Each source (saveBase) is printed once, as a header, with its items indented below it
        if (item.sourceIndex !== previousSourceIndex) {
            previousSourceIndex = item.sourceIndex
            // CHANGE COLORS
            console.log(cyanText(toDisplayPath(path.resolve(item.sourceSaveBase))))
        }

        const fullSavePath = path.resolve(item.sourceSaveBase, item.targetPath)
        const exists = fs.existsSync(fullSavePath)

        // CHANGE COLORS
        console.log(boldColorText(`    ${toDisplayPath(item.targetPath)}`))

        if (exists) {
            // CHANGE COLORS
            console.log(greenText(`    [OK] Folder found\n`))
        } else {
            // CHANGE COLORS
            console.log(redText(`    [ERROR] Folder not found\n`))
            allExist = false
        }
    }

    if (!allExist && CONFIG.DEV_MODE) {
        // CHANGE COLORS
        console.log(yellowText('    [DEV] Missing folders ignored, continuing anyway.\n'))
        return true
    }

    if (!allExist) {
        // CHANGE COLORS
        console.log(redText('    Backup cancelled.'))
        // CHANGE COLORS
        await askText(dimText('\nPress enter to return to the main menu...'))
        console.log('')
        return false
    }
    return true
}

async function checkBackupItems(game) {
    const itemsWithStatus = []

    console.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    console.log(yellowText('[CHECKING BACKUP ITEMS]\n'))

    let previousRepoBase = null

    for (let i = 0; i < game.items.length; i++) {
        const item = game.items[i]
        const { sourcePath, destPath, itemName, displayName, repoBase } = getItemPaths(game, item)
        const exists = checkIfItemHasContent(destPath, item.type)

        itemsWithStatus.push({ ...item, sourcePath, destPath, itemName, displayName, exists })

        // Each backup destination folder is printed once, as a header, with its items indented below it
        if (repoBase !== previousRepoBase) {
            previousRepoBase = repoBase
            // CHANGE COLORS
            console.log(cyanText(toDisplayPath(repoBase)))
        }

        if (exists) {
            // CHANGE COLORS
            console.log(greenText(`    [${i + 1}] [${item.type.toUpperCase()}] ${displayName} - EXISTS`))
        } else {
            // CHANGE COLORS
            console.log(redText(`    [${i + 1}] [${item.type.toUpperCase()}] ${displayName} - NOT FOUND`))
        }
        // CHANGE COLORS
        console.log(boldColorText(`        ${toDisplayPath(item.targetPath)}`))
        console.log('')
    }

    // CHANGE COLORS
    await askText(dimText('Press enter to continue...'))
    console.log('')
    return itemsWithStatus
}

async function askDeletePlan(itemsWithStatus, doCopy) {
    const toDelete = []
    if (!doCopy) return toDelete

    const hasAnyExistingItem = itemsWithStatus.some(item => item.exists)
    if (!hasAnyExistingItem) {
        itemsWithStatus.forEach(item => item.action = 'CREATE')
        return toDelete
    }

    console.clear()
    printSectionTitle('BACKUP SCRIPT')
    // CHANGE COLORS
    console.log(yellowText('[DELETE OLD BACKUP ITEMS]\n'))

    for (let i = 0; i < itemsWithStatus.length; i++) {
        const item = itemsWithStatus[i]

        if (item.exists) {
            // CHANGE COLORS
            const shouldDelete = await askYesNoKey(yellowText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.displayName}`) + '\n' + dimText('Delete?'), 'n')
            if (shouldDelete) {
                toDelete.push(item)
                item.action = 'DELETE'
                // CHANGE COLORS
                console.log(redText('    [TO DELETE]'))
            } else {
                // CHANGE COLORS
                const shouldAdd = await askYesNoKey(dimText('Add missing/changed files only?'), 'n')
                if (shouldAdd) {
                    item.action = 'ADD'
                    // CHANGE COLORS
                    console.log(yellowText('    [TO ADD MISSING/CHANGED]'))
                } else {
                    item.action = 'KEEP'
                    // CHANGE COLORS
                    console.log(greenText('    [KEPT]'))
                }
            }
        } else {
            item.action = 'CREATE'
            // CHANGE COLORS
            console.log(redText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.displayName} - NOT FOUND`))
            // CHANGE COLORS
            console.log(dimText('    [WILL BE CREATED]'))
        }
        console.log('')
    }
    return toDelete
}






function countFiles(dir) {
    let count = 0;
    try {
        const files = fs.readdirSync(dir);
        for (const file of files) {
            const fullPath = path.join(dir, file);
            if (fs.statSync(fullPath).isDirectory()) {
                count += countFiles(fullPath);
            } else {
                count++;
            }
        }
    } catch (e) { }
    return count;
}

function createProgressPrinter(totalFiles) {
    let lastPercent = -1

    return (processedFiles, force = false, note = '') => {
        if (totalFiles === 0) return
        const percent = Math.floor((processedFiles / totalFiles) * 100)
        if (percent === lastPercent && !force) return
        lastPercent = percent

        const shortNote = note ? ` - ${note.slice(0, 40)}` : ''
        readline.clearLine(process.stdout, 0)
        readline.cursorTo(process.stdout, 0)
        // CHANGE COLORS
        process.stdout.write(dimText(`    Progress: [${processedFiles}/${totalFiles}] ${percent}%${shortNote}`))
    }
}

function clearProgressLine() {
    readline.clearLine(process.stdout, 0)
    readline.cursorTo(process.stdout, 0)
    process.stdout.write('\r\x1b[K')
}

// ----------------------------------------------------------------------------
// DISK WRITES: these are the ONLY functions that create, change or delete files/folders.
// In DEV_MODE they do nothing, everything else in the script still runs for real.
// ----------------------------------------------------------------------------
function makeDirectory(dirPath) {
    if (CONFIG.DEV_MODE) return
    fs.mkdirSync(dirPath, { recursive: true })
}

function copyFileKeepingDate(sourcePath, destPath, sourceStat) {
    if (CONFIG.DEV_MODE) return
    fs.copyFileSync(sourcePath, destPath)
    // Keep the original mtime, so the next ADD run can trust it
    fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
}

function alignFileDate(destPath, sourceStat) {
    if (CONFIG.DEV_MODE) return
    fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
}

function deletePath(targetPath) {
    if (CONFIG.DEV_MODE) return
    fs.rmSync(targetPath, { recursive: true, force: true })
}

function copyWithProgress(source, dest) {
    const totalFiles = fs.statSync(source).isDirectory() ? countFiles(source) : 1
    const printProgress = createProgressPrinter(totalFiles)
    let copiedFiles = 0

    const copyRecursive = (sourcePath, destPath) => {
        const sourceStat = fs.statSync(sourcePath)
        if (sourceStat.isDirectory()) {
            if (!fs.existsSync(destPath)) makeDirectory(destPath)
            for (const entryName of fs.readdirSync(sourcePath)) {
                copyRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName))
            }
        } else {
            copyFileKeepingDate(sourcePath, destPath, sourceStat)
            copiedFiles++
            printProgress(copiedFiles)
        }
    }

    printProgress(0, true)
    copyRecursive(source, dest)
    clearProgressLine()

    return copiedFiles
}

// SHA-256 by chunks (sync), never loads the whole file into memory
function hashFile(filePath) {
    const hash = crypto.createHash('sha256')
    const chunkBuffer = Buffer.allocUnsafe(HASH_CHUNK_SIZE)
    const fileDescriptor = fs.openSync(filePath, 'r')

    try {
        let bytesRead
        while ((bytesRead = fs.readSync(fileDescriptor, chunkBuffer, 0, chunkBuffer.length, null)) > 0) {
            hash.update(chunkBuffer.subarray(0, bytesRead))
        }
    } finally {
        fs.closeSync(fileDescriptor)
    }

    return hash.digest('hex')
}

// Layers: 1) missing  2) size  3) mtime  4) hash (only if size is equal but mtime differs)
function compareFileWithBackup(sourcePath, destPath, sourceStat, onHashStart) {
    if (!fs.existsSync(destPath)) {
        return { needsCopy: true, isNew: true, verifiedByHash: false }
    }

    const destStat = fs.statSync(destPath)

    if (destStat.size !== sourceStat.size) {
        return { needsCopy: true, isNew: false, verifiedByHash: false }
    }

    if (Math.abs(destStat.mtimeMs - sourceStat.mtimeMs) <= MTIME_TOLERANCE_MS) {
        return { needsCopy: false, isNew: false, verifiedByHash: false }
    }

    if (onHashStart) onHashStart()
    const isSameContent = hashFile(sourcePath) === hashFile(destPath)
    return { needsCopy: !isSameContent, isNew: false, verifiedByHash: isSameContent }
}

// Copies only what is new or changed. Never deletes anything from the backup.
function syncWithProgress(source, dest) {
    const totalFiles = fs.statSync(source).isDirectory() ? countFiles(source) : 1
    const printProgress = createProgressPrinter(totalFiles)
    const report = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, verifiedByHash: 0, onlyInBackup: 0 }
    let processedFiles = 0

    const syncRecursive = (sourcePath, destPath) => {
        const sourceStat = fs.statSync(sourcePath)

        if (sourceStat.isDirectory()) {
            makeDirectory(destPath)
            const sourceEntries = fs.readdirSync(sourcePath)

            for (const entryName of sourceEntries) {
                syncRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName))
            }

            // (in DEV_MODE the backup folder may not exist, because nothing is created)
            if (fs.existsSync(destPath)) {
                const sourceEntrySet = new Set(sourceEntries)
                for (const backupEntryName of fs.readdirSync(destPath)) {
                    if (!sourceEntrySet.has(backupEntryName)) report.onlyInBackup++
                }
            }
            return
        }

        const comparison = compareFileWithBackup(
            sourcePath,
            destPath,
            sourceStat,
            () => printProgress(processedFiles, true, `hashing ${path.basename(sourcePath)}`)
        )

        if (comparison.needsCopy) {
            makeDirectory(path.dirname(destPath))
            copyFileKeepingDate(sourcePath, destPath, sourceStat)
            if (comparison.isNew) report.newFiles++
            else report.changedFiles++
        } else {
            report.unchangedFiles++
            if (comparison.verifiedByHash) {
                // Same content, only the date differed: align it so the hash is not needed next time
                alignFileDate(destPath, sourceStat)
                report.verifiedByHash++
            }
        }

        processedFiles++
        printProgress(processedFiles)
    }

    printProgress(0, true)
    syncRecursive(source, dest)
    clearProgressLine()

    return report
}

async function executeBackup(game, itemsWithStatus, toDelete, doCopy) {
    console.clear()
    printSectionTitle('BACKUP SCRIPT')
    // CHANGE COLORS
    console.log(yellowText('[SUMMARY]'))
    // CHANGE COLORS
    console.log(purpleText(`- Game ID: ${game.name}`))
    // CHANGE COLORS
    console.log(cyanText(`- Copy: ${doCopy ? 'Yes' : 'No'}`))

    if (doCopy) {
        // CHANGE COLORS
        console.log(yellowText('\n[DELETE PLAN]'))
        itemsWithStatus.forEach((item, index) => {
            // CHANGE COLORS
            let color = greenText
            let action = item.action
            // CHANGE COLORS
            if (action === 'DELETE') color = redText
            // CHANGE COLORS
            else if (action === 'CREATE') color = cyanText
            // CHANGE COLORS
            else if (action === 'KEEP') color = greenText
            // CHANGE COLORS
            else if (action === 'ADD') color = yellowText
            console.log(color(`- [${index + 1}] ${item.type} ${item.displayName} - ${action}`))
        })
    }
    // CHANGE COLORS
    console.log(dimText('\n===========================================\n'))

    if (toDelete.length > 0) {
        // CHANGE COLORS
        console.log(yellowText('[DELETING...]'))
        for (const item of toDelete) {
            if (fs.existsSync(item.destPath)) {
                deletePath(item.destPath)
                // CHANGE COLORS
                console.log(redText(`- [${item.displayName}] ${CONFIG.DEV_MODE ? 'Would be deleted' : 'Deleted'}`))
            } else {
                // CHANGE COLORS
                console.log(yellowText(`- [${item.displayName}] Not found`))
            }
        }
        // CHANGE COLORS
        console.log(dimText('\n===========================================\n'))
    }

    if (doCopy) {
        // CHANGE COLORS
        console.log(yellowText('[COPYING...]\n'))
        for (const item of itemsWithStatus) {
            // AQUI ESTÁ A CORREÇÃO: Se for KEEP, ignora a cópia deste item!
            if (item.action === 'KEEP') {
                // CHANGE COLORS
                console.log(dimText(`[${item.displayName}] Skipped (KEEP)\n`))
                continue
            }

            if (!fs.existsSync(item.sourcePath)) {
                // CHANGE COLORS
                console.log(redText(`[${item.displayName}] ERROR: Source not found`))
                continue
            }

            const destDir = path.dirname(item.destPath)
            if (!fs.existsSync(destDir)) makeDirectory(destDir)

            // CHANGE COLORS
            console.log(purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`))
            // CHANGE COLORS
            console.log(cyanText(`    From: ${item.sourcePath}`))
            // CHANGE COLORS
            console.log(cyanText(`    To:   ${item.destPath}`))

            try {
                if (item.action === 'ADD') {
                    const report = syncWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    console.log(greenText(CONFIG.DEV_MODE ? '    [DEV] Would be synced' : '    [OK] Synced'))
                    // CHANGE COLORS
                    console.log(dimText(`    New: ${report.newFiles} | Changed: ${report.changedFiles} | Unchanged: ${report.unchangedFiles} (${report.verifiedByHash} verified by hash)`))
                    if (report.onlyInBackup > 0) {
                        // CHANGE COLORS
                        console.log(dimText(`    Only in backup (not touched): ${report.onlyInBackup}`))
                    }
                    console.log('')
                } else {
                    const copiedFiles = copyWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    console.log(greenText(CONFIG.DEV_MODE ? `    [DEV] Would be copied (${copiedFiles} files)\n` : '    [OK] Copied\n'))
                }
            } catch (err) {
                // CHANGE COLORS
                console.log(redText(`    [FAILED] ${err.message}\n`))
            }
        }
    }

    // CHANGE COLORS
    console.log(greenText('[PROCESS FINISHED]'))
    if (CONFIG.DEV_MODE) {
        // CHANGE COLORS
        console.log(yellowText('[DEV MODE] Nothing was written to the disk.'))
    }
    console.log('')
}

async function askOpenBackupFolder(itemsWithStatus) {
    // CHANGE COLORS
    const openFolder = await askYesNoKey(yellowText('Open backup folder?'), 'n')
    if (openFolder) {
        let baseDest;
        const isModItem = itemsWithStatus[0].isMod !== undefined ? itemsWithStatus[0].isMod : itemsWithStatus[0]._gameIsMod;

        if (CONFIG.TEST_MODE) {
            baseDest = isModItem ? CONFIG.TEST_MODS_BASE_PATH : CONFIG.TEST_BASE_PATH;
        } else {
            baseDest = isModItem ? CONFIG.MODS_BASE_PATH : CONFIG.GITHUB_BASE_PATH;
        }

        const finalRepoBase = itemsWithStatus[0]?.repoBase || baseDest;
        const windowsPath = finalRepoBase.replace(/\//g, '\\');
        exec(`explorer "${windowsPath}"`)
    }
}

async function askOpenSourceFolder(game) {
    // CHANGE COLORS
    const openSource = await askYesNoKey(yellowText('Open save/mod/config folder?'), 'n')
    if (openSource) {
        // One Explorer window per source (saveBase) of the game
        for (const source of game.sources) {
            if (fs.existsSync(source.saveBase)) {
                const windowsPath = source.saveBase.replace(/\//g, '\\');
                exec(`explorer "${windowsPath}"`);
            } else {
                // CHANGE COLORS
                console.log(redText(`    [ERROR] Source folder (saveBase) not found on disk: ${source.saveBase}`));
            }
        }
    }
}

// ----------------------------------------------------------------------------
// INSTALL MODS / CONFIGS: stored files (MODS_BASE_PATH) -> game folder
// Uses syncWithProgress, so it only copies new/changed files and never deletes.
// ----------------------------------------------------------------------------
function getInstallPaths(game, item) {
    const { sourcePath, destPath, displayName } = getItemPaths(game, item)
    let gamePath = sourcePath

    if (CONFIG.TEST_MODE) {
        const testBase = path.join(CONFIG.TEST_INSTALL_BASE_PATH, game.folderName || game.name, `source_${item.sourceIndex + 1}`)
        gamePath = path.join(testBase, item.targetPath)
    }

    return { storedPath: destPath, gamePath, displayName }
}

// Read only: counts what an install would do, without writing anything
function analyzeInstall(storedPath, gamePath, report) {
    const storedStat = fs.statSync(storedPath)

    if (storedStat.isDirectory()) {
        for (const entryName of fs.readdirSync(storedPath)) {
            analyzeInstall(path.join(storedPath, entryName), path.join(gamePath, entryName), report)
        }
        return report
    }

    const comparison = compareFileWithBackup(storedPath, gamePath, storedStat)

    if (!comparison.needsCopy) {
        report.unchangedFiles++
    } else if (comparison.isNew) {
        report.newFiles++
    } else {
        report.changedFiles++
        if (fs.statSync(gamePath).mtimeMs - storedStat.mtimeMs > MTIME_TOLERANCE_MS) report.newerInGame++
    }

    return report
}

async function runInstall(game) {
    console.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)

    // The game must already be installed (every saveBase has to exist), unless SKIP_GAME_FOLDER_CHECK is true
    const skipFolderCheck = CONFIG.TEST_MODE || CONFIG.SKIP_GAME_FOLDER_CHECK
    const missingBases = skipFolderCheck ? [] : game.sources.filter(source => !fs.existsSync(source.saveBase))

    if (missingBases.length > 0) {
        for (const source of missingBases) {
            // CHANGE COLORS
            console.log(redText(`[ERROR] Game folder not found: ${toDisplayPath(source.saveBase)}`))
        }
        if (!CONFIG.DEV_MODE) {
            // CHANGE COLORS
            await askText(dimText('\nPress enter to return to the main menu...'))
            return
        }
        // CHANGE COLORS
        console.log(yellowText('[DEV] Missing folders ignored, continuing anyway.\n'))
    }

    // CHANGE COLORS
    console.log(yellowText('[CHECKING FILES]\n'))

    const itemsToInstall = []
    const totals = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0 }
    let previousSourceIndex = -1

    game.items.forEach((item, index) => {
        const { storedPath, gamePath, displayName } = getInstallPaths(game, item)

        if (item.sourceIndex !== previousSourceIndex) {
            previousSourceIndex = item.sourceIndex
            // CHANGE COLORS
            console.log(cyanText(toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length))))
        }

        const label = `    [${index + 1}] [${item.type.toUpperCase()}] ${displayName}`

        if (!checkIfItemHasContent(storedPath, item.type)) {
            // CHANGE COLORS
            console.log(redText(`${label} - NOT IN BACKUP (skip)`))
            // CHANGE COLORS
            console.log(dimText(`        ${toDisplayPath(storedPath)}`))
            return
        }

        let report
        try {
            report = analyzeInstall(storedPath, gamePath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0 })
        } catch (err) {
            // CHANGE COLORS
            console.log(redText(`${label} - CAN'T CHECK (skip): ${err.message}`))
            return
        }

        for (const key of Object.keys(totals)) totals[key] += report[key]

        if (report.newFiles + report.changedFiles === 0) {
            // CHANGE COLORS
            console.log(greenText(`${label} - UP TO DATE`))
            return
        }

        itemsToInstall.push({ type: item.type, storedPath, gamePath, displayName })
        // CHANGE COLORS
        console.log(yellowText(`${label} - New: ${report.newFiles} | Replace: ${report.changedFiles}`))
    })

    // CHANGE COLORS
    console.log(dimText('\n===========================================\n'))
    // CHANGE COLORS
    console.log(`New: ${totals.newFiles} | Replace: ${totals.changedFiles} | Unchanged: ${totals.unchangedFiles}`)
    if (totals.newerInGame > 0) {
        // CHANGE COLORS
        console.log(redText(`[WARNING] ${totals.newerInGame} file(s) to replace are NEWER in the game folder than in the backup.`))
    }
    console.log('')

    if (itemsToInstall.length === 0) {
        // CHANGE COLORS
        console.log(greenText('Nothing to install.\n'))
    } else if (await askYesNoKey(yellowText('Install to game folder? (close the game first)'), 'n')) {
        installItems(itemsToInstall)
    } else {
        // CHANGE COLORS
        console.log(dimText('Install cancelled.\n'))
    }

    await askOpenSourceFolder(game)
}

function installItems(itemsToInstall) {
    let failedCount = 0
    // CHANGE COLORS
    console.log(yellowText('\n[INSTALLING...]\n'))

    for (const item of itemsToInstall) {
        // CHANGE COLORS
        console.log(purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`))
        // CHANGE COLORS
        console.log(cyanText(`    From: ${toDisplayPath(item.storedPath)}`))
        // CHANGE COLORS
        console.log(cyanText(`    To:   ${toDisplayPath(item.gamePath)}`))

        try {
            const report = syncWithProgress(item.storedPath, item.gamePath)
            // CHANGE COLORS
            console.log(greenText(CONFIG.DEV_MODE ? '    [DEV] Would be installed' : '    [OK] Installed'))
            // CHANGE COLORS
            console.log(dimText(`    New: ${report.newFiles} | Replaced: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}\n`))
        } catch (err) {
            failedCount++
            // CHANGE COLORS
            console.log(redText(`\n    [FAILED] ${err.message}\n`))
        }
    }

    if (failedCount > 0) {
        // CHANGE COLORS
        console.log(redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`))
    } else {
        // CHANGE COLORS
        console.log(greenText('[PROCESS FINISHED]'))
    }
    if (CONFIG.DEV_MODE) {
        // CHANGE COLORS
        console.log(yellowText('[DEV MODE] Nothing was written to the disk.'))
    }
    console.log('')
}

async function runBackup(game) {
    const folderExists = await checkGameFolder(game)
    if (!folderExists) return

    // CHANGE COLORS
    const doCopy = await askYesNoKey(yellowText('Copy files to backup?'), 'y')
    const itemsWithStatus = await checkBackupItems(game)
    const toDelete = await askDeletePlan(itemsWithStatus, doCopy)

    await executeBackup(game, itemsWithStatus, toDelete, doCopy)

    // Adiciona a flag isMod do jogo aos items para o askOpenBackupFolder saber qual pasta abrir
    itemsWithStatus.forEach(item => item._gameIsMod = game.isMod)

    // Perguntas finais
    await askOpenBackupFolder(itemsWithStatus)
    await askOpenSourceFolder(game)
}

async function runMenuCycle() {
    while (true) {
        const mode = await askMainMenu()
        if (!mode) break

        const game = await askGame(mode)
        if (!game) continue // back to the main menu

        if (mode === 'install') await runInstall(game)
        else await runBackup(game)
    }
    console.log('')
}

async function main() {
    try {
        await runMenuCycle()
    } catch (err) {
        // CHANGE COLORS
        console.error(redText(`\nErro inesperado: ${err.message}`))
        console.log('')
        process.exit(1)
    }
}

// The arrow menus hide the cursor: it always comes back, even if the script stops with an error
process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR)
})

main()