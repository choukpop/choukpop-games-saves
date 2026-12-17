/**
 * ============================================================================
 * 📖 DATABASE.JSON — GUIA RÁPIDO
 * ============================================================================
 * Estrutura: JOGO → "sources" (pastas de origem) → "items" (pastas/ficheiros)
 *
 * MODO DE MENU (CONFIG.MENU_MODE):
 *   'arrows' → setas ↑↓ + Enter (default; ordem = ordem do JSON)
 *   'ids'    → escrever o ID do jogo
 *   'both'   → setas + escrever o ID a qualquer momento
 *
 * JOGO:
 *   id               (opcional) ID fixo. Em 'arrows' é ignorado para ordem.
 *   name             nome mostrado no menu
 *   folderName       pasta base dentro do repositório de backups
 *   isMod            (opcional) jogo inteiro vai para MODS_BASE_PATH
 *   lastWorkingPatch (opcional, texto) ex: "1.7.3" → mostra [PATCH 1.7.3]
 *   sources          lista de { saveBase, backupFolder?, items }
 *   categories       (opcional, só mods_configs) "mods" e/ou "configs"
 *
 * SOURCE:
 *   saveBase  pasta de origem (%USERPROFILE% é substituído)
 *   backupFolder  (opcional) pasta extra no destino do backup, entre o subFolder e o targetPath.
 *                 Serve para separar origens diferentes do mesmo jogo (ex: "Game" e "AppData").
 *                 Ex: MODDED/CONFIGS/Game/FactoryGame/Configs. Sem isto, fica como sempre.
 *   items     lista de { type, targetPath, subFolder?, isMod?, displayName? }
 *
 * ITEM:
 *   type         "folder" | "file"
 *   targetPath   caminho dentro do saveBase
 *   subFolder    (opcional) subpasta no destino. Atalhos: "mods" → MODDED/MODS, "configs" → MODDED/CONFIGS.
 *                Qualquer outro texto é usado como caminho (ex: "MODDED/NEW MODS").
 *   isMod        (opcional) sobrepõe o isMod do jogo
 *   displayName  (opcional) nome bonito só na consola
 *
 * LISTAS DO DATABASE: "games" (saves) e "mods_configs" (mods/configs).
 *
 * NAVEGAÇÃO (modos 'arrows' e 'both'):
 *   ↑/↓ mover | Home/End | Enter escolher | Esc/Backspace voltar | Ctrl+C sair
 *   No modo 'both' podes escrever o ID directamente (ex: "1.1" ou "1,1").
 *
 * INSTALL (opção 3): MODS_BASE_PATH/folderName/subFolder/backupFolder/targetPath → saveBase/targetPath
 * Só copia o que é novo/diferente. Nunca apaga nada na pasta do jogo.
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

    MENU_MODE: 'arrows',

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

function parseJsonWithComments(text) {
    const outputChars = []
    let insideString = false
    let index = 0

    if (text.charCodeAt(0) === 0xFEFF) index++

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

        if (currentChar === '/' && nextChar === '/') {
            while (index < text.length && text[index] !== '\n' && text[index] !== '\r') {
                outputChars.push(' ')
                index++
            }
            continue
        }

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

        if (source.backupFolder !== undefined) {
            const backupFolder = source.backupFolder
            if (typeof backupFolder !== 'string' || backupFolder.trim() === '' || path.isAbsolute(backupFolder) || backupFolder.split(/[\\/]/).includes('..')) {
                failDatabase(`${sourceLabel}: "backupFolder" must be a folder name in quotes, like "Game" (no ".." and no full paths).`)
            }
        }

        const sourceSaveBase = resolveSaveBase(source.saveBase)
        sources.push({ ...source, saveBase: sourceSaveBase })

        source.items.forEach((item, itemIndex) => {
            if (item.saveBase !== undefined) {
                failDatabase(`${sourceLabel}, item #${itemIndex + 1}: "saveBase" inside an item is no longer supported. Create another source with that "saveBase" instead.`)
            }
            items.push({ ...item, sourceSaveBase, sourceIndex, backupFolder: source.backupFolder })
        })
    })

    const categories = [].concat(game.categories || []).map(category => String(category).toLowerCase())
    const unknownCategory = categories.find(category => !CATEGORY_TAGS.some(tag => tag.key === category))
    if (unknownCategory !== undefined) {
        failDatabase(`${gameLabel}: unknown category "${unknownCategory}". Use "mods" and/or "configs".`)
    }

    if (game.lastWorkingPatch !== undefined && (typeof game.lastWorkingPatch !== 'string' || game.lastWorkingPatch.trim() === '')) {
        failDatabase(`${gameLabel}: "lastWorkingPatch" must be a text with quotes, like "1.7.3".`)
    }

    return { ...game, categories, sources, items }
}

const database = (() => {
    const gamesList = (parsedDb.games || []).map(g => normalizeGame({ ...g, _category: 'games' }))
    const modsList = (parsedDb.mods_configs || []).map(g => normalizeGame({ ...g, _category: 'mods_configs' }))

    const assignIds = (list, firstAutoId) => {
        const reservedIds = new Set(
            list.filter(game => game.id !== undefined).map(game => Math.trunc(Number(game.id)))
        )

        let nextAutoId = firstAutoId
        const getAutoId = () => {
            while (reservedIds.has(nextAutoId)) nextAutoId++
            return nextAutoId++
        }

        return list.map(game => ({ ...game, id: game.id !== undefined ? game.id : getAutoId() }))
    }

    return [...assignIds(gamesList, 0), ...assignIds(modsList, 1)]
})()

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

function toDisplayPath(somePath) {
    return path.normalize(somePath).replace(/\//g, '\\')
}

// "subFolder" shortcuts: write "mods" or "configs" in the database and it becomes the full folder.
// Any other text is used exactly as written, so old values like "MODDED/MODS" keep working.
const SUBFOLDER_SHORTCUTS = {
    mods: 'MODDED/MODS',
    configs: 'MODDED/CONFIGS'
}

function resolveSubFolder(subFolder) {
    const shortcut = SUBFOLDER_SHORTCUTS[String(subFolder).trim().toLowerCase()]
    return shortcut || subFolder
}

function getItemPaths(game, item) {
    const sourcePath = path.resolve(item.sourceSaveBase, item.targetPath)
    const itemName = path.basename(sourcePath)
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
        repoBase = path.normalize(path.join(repoBase, resolveSubFolder(item.subFolder)))
    }

    if (item.backupFolder) {
        repoBase = path.normalize(path.join(repoBase, item.backupFolder))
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
    printDevBanner()
    console.log('')

    if (subtitle) {
        // CHANGE COLORS
        console.log(boldColorText(subtitle))
        console.log('')
    }
}

const MENU_SUBTITLES = {
    saves: 'Backup Games',
    mods: 'Backup Mods / Configs',
    install: 'Install Mods / Configs'
}

const KEYS_UP = ['\x1b[A', '\x1bOA']
const KEYS_DOWN = ['\x1b[B', '\x1bOB']
const KEYS_FIRST = ['\x1b[H', '\x1bOH', '\x1b[1~']
const KEYS_LAST = ['\x1b[F', '\x1bOF', '\x1b[4~']
const KEYS_ENTER = ['\r', '\n']
const KEYS_BACK = ['\x1b', '\x7f', '\b']
const KEY_PATTERN = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|[\s\S]/g
const SCREEN_ROWS_RESERVED = 14

const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'

function askChoiceWithArrows({ drawScreen, options, renderOption, hintText, getId }) {
    return new Promise(resolve => {
        let selectedIndex = 0
        let firstVisibleIndex = 0
        let typedBuffer = ''
        let typedBufferTimer = null

        const drawEverything = () => {
            const maxVisibleOptions = Math.max(5, (process.stdout.rows || 30) - SCREEN_ROWS_RESERVED)

            if (selectedIndex < firstVisibleIndex) firstVisibleIndex = selectedIndex
            if (selectedIndex >= firstVisibleIndex + maxVisibleOptions) firstVisibleIndex = selectedIndex - maxVisibleOptions + 1
            const endVisibleIndex = Math.min(options.length, firstVisibleIndex + maxVisibleOptions)

            drawScreen()

            if (firstVisibleIndex > 0) {
                // CHANGE COLORS
                console.log(dimText(`  ... ${firstVisibleIndex} more above`))
            }
            for (let optionIndex = firstVisibleIndex; optionIndex < endVisibleIndex; optionIndex++) {
                console.log(renderOption(options[optionIndex], optionIndex === selectedIndex, typedBuffer))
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

        const resetTypedBuffer = () => {
            typedBuffer = ''
            if (typedBufferTimer) { clearTimeout(typedBufferTimer); typedBufferTimer = null }
        }

        const onKeyPress = receivedText => {
            for (const keyText of receivedText.match(KEY_PATTERN)) {
                if (keyText === '\x03') {
                    process.stdout.write(SHOW_CURSOR + '\n')
                    process.exit(130)
                }

                if (KEYS_UP.includes(keyText)) {
                    selectedIndex = (selectedIndex - 1 + options.length) % options.length
                    resetTypedBuffer()
                    drawEverything()
                } else if (KEYS_DOWN.includes(keyText)) {
                    selectedIndex = (selectedIndex + 1) % options.length
                    resetTypedBuffer()
                    drawEverything()
                } else if (KEYS_FIRST.includes(keyText)) {
                    selectedIndex = 0
                    resetTypedBuffer()
                    drawEverything()
                } else if (KEYS_LAST.includes(keyText)) {
                    selectedIndex = options.length - 1
                    resetTypedBuffer()
                    drawEverything()
                } else if (KEYS_ENTER.includes(keyText)) {
                    finish(options[selectedIndex])
                    return
                } else if (KEYS_BACK.includes(keyText)) {
                    if (CONFIG.MENU_MODE === 'both' && typedBuffer) {
                        typedBuffer = typedBuffer.slice(0, -1)
                        drawEverything()
                    } else {
                        finish(null)
                        return
                    }
                } else if (CONFIG.MENU_MODE === 'both' && getId && /^[\d.,a-zA-Z]$/.test(keyText)) {
                    typedBuffer += keyText
                    const normalized = typedBuffer.replace(',', '.')
                    const match = options.find(option => String(getId(option)) === normalized)
                    if (match) {
                        resetTypedBuffer()
                        finish(match)
                        return
                    }
                    if (typedBufferTimer) clearTimeout(typedBufferTimer)
                    typedBufferTimer = setTimeout(() => { typedBuffer = ''; drawEverything() }, 1000)
                    drawEverything()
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

async function askMainMenuArrows() {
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

async function askMainMenuIds() {
    let errorMessage = ''

    while (true) {
        console.clear()
        printMainTitle()
        // CHANGE COLORS
        console.log(`${cyanText('1'.padEnd(3))} Save Backups`)
        // CHANGE COLORS
        console.log(`${cyanText('2'.padEnd(3))} Mods / Configs`)
        // CHANGE COLORS
        console.log(`${cyanText('3'.padEnd(3))} Install Mods / Configs`)
        console.log('')
        // CHANGE COLORS
        if (errorMessage) console.log(redText(errorMessage))

        // CHANGE COLORS
        const option = await askText(yellowText('Option (enter = exit):') + ' ')

        if (!option) return null
        if (option === '1') return 'saves'
        if (option === '2') return 'mods'
        if (option === '3') return 'install'
        errorMessage = `Invalid option: ${option}`
    }
}

function askMainMenu() {
    if (CONFIG.MENU_MODE === 'ids') return askMainMenuIds()
    return askMainMenuArrows()
}

function getPatchLabel(game) {
    return game.lastWorkingPatch ? `[PATCH ${game.lastWorkingPatch.trim()}]` : ''
}

function getListForMode(mode) {
    const category = mode === 'saves' ? 'games' : 'mods_configs'
    return database.filter(game => game._category === category)
}

async function askGameIds(mode) {
    const maxNameLength = database.reduce((max, game) => Math.max(max, game.name.length), 0)
    const paddingWidth = Math.max(maxNameLength + 2, 25)
    const sectionTitle = mode === 'saves' ? 'GAMES' : 'MODS / CONFIGS'
    const list = getListForMode(mode)
        .sort((first, second) => String(first.id).localeCompare(String(second.id), undefined, { numeric: true }))
    const patchColumnWidth = list.reduce((max, game) => Math.max(max, getPatchLabel(game).length), 0)
    let errorMessage = ''

    while (true) {
        console.clear()
        // CHANGE COLORS
        printMainTitle(purpleText(MENU_SUBTITLES[mode]))

        // CHANGE COLORS
        console.log(yellowText(`[${sectionTitle}]`))
        list.forEach(game => {
            const itemCount = game.items.length
            const itemText = itemCount === 1 ? '1 item' : `${itemCount} items`
            const paddedName = game.name.padEnd(paddingWidth, ' ')
            const categoryTags = game._category === 'mods_configs' ? formatCategoryTags(game) : ''
            const patchLabel = getPatchLabel(game)
            // CHANGE COLORS
            const patchColumn = patchColumnWidth > 0 ? ` ${greenText(patchLabel)}${' '.repeat(patchColumnWidth - patchLabel.length)}` : ''
            const tags = categoryTags + patchColumn
            const tagsWithSpacing = tags === '' ? '' : `${tags}   `

            // CHANGE COLORS
            console.log(`${cyanText(game.id.toString().padEnd(3))} ${paddedName} ${tagsWithSpacing}${dimText(`(${itemText})`)}`)
        })
        console.log('')

        // CHANGE COLORS
        if (errorMessage) console.log(redText(errorMessage))

        const actionText = mode === 'install' ? 'install' : 'back up'
        // CHANGE COLORS
        const gameIdText = await askText(yellowText(`Game ID to ${actionText} (enter = back):`) + ' ')

        if (!gameIdText) return null

        const typedId = gameIdText.replace(',', '.')
        const game = list.find(entry => String(entry.id) === typedId)
        if (game) return game
        errorMessage = `Invalid ID: ${gameIdText}`
    }
}

async function askGameArrows(mode) {
    const maxNameLength = database.reduce((max, game) => Math.max(max, game.name.length), 0)
    const paddingWidth = Math.max(maxNameLength + 2, 25)
    const sectionTitle = mode === 'saves' ? 'GAMES' : 'MODS / CONFIGS'
    const actionText = mode === 'install' ? 'install' : 'back up'
    const list = getListForMode(mode)
    const patchColumnWidth = list.reduce((max, game) => Math.max(max, getPatchLabel(game).length), 0)
    const showIds = CONFIG.MENU_MODE === 'both'
    const idColumnWidth = showIds
        ? list.reduce((max, game) => Math.max(max, String(game.id).length), 0) + 1
        : 0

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

    const renderGame = (game, isSelected, typedBuffer) => {
        const itemCount = game.items.length
        const itemText = itemCount === 1 ? '1 item' : `${itemCount} items`
        const paddedName = game.name.padEnd(paddingWidth, ' ')
        const categoryTags = game._category === 'mods_configs' ? formatCategoryTags(game) : ''
        const patchLabel = getPatchLabel(game)
        // CHANGE COLORS
        const patchColumn = patchColumnWidth > 0 ? ` ${greenText(patchLabel)}${' '.repeat(patchColumnWidth - patchLabel.length)}` : ''
        const tags = categoryTags + patchColumn
        const tagsWithSpacing = tags === '' ? '' : `${tags}   `

        // CHANGE COLORS
        const pointerText = isSelected ? cyanText('>') : ' '
        // CHANGE COLORS
        const nameText = isSelected ? cyanText(paddedName) : paddedName

        let idText = ''
        if (showIds) {
            const idString = String(game.id)
            const normalized = typedBuffer.replace(',', '.')
            const isMatch = normalized && idString.startsWith(normalized)
            // CHANGE COLORS
            const coloredId = isMatch ? yellowText(idString) : dimText(idString)
            idText = coloredId + ' '.repeat(idColumnWidth - idString.length)
        }

        // CHANGE COLORS
        return `${idText}${pointerText} ${nameText} ${tagsWithSpacing}${dimText(`(${itemText})`)}`
    }

    const hintLines = [
        // CHANGE COLORS
        yellowText(`Choose the game to ${actionText}`),
        // CHANGE COLORS
        dimText('Up/Down = move | Enter = select | Esc = back' + (showIds ? ' | Type an ID to jump' : ''))
    ]

    return askChoiceWithArrows({
        drawScreen,
        options: list,
        renderOption: renderGame,
        hintText: hintLines.join('\n'),
        getId: game => game.id
    })
}

function askGame(mode) {
    if (CONFIG.MENU_MODE === 'ids') return askGameIds(mode)
    return askGameArrows(mode)
}

async function checkGameFolder(game) {
    console.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    console.log(yellowText('[GAME SAVE FOLDERS]'))

    let allExist = true

    let previousSourceIndex = -1

    for (const item of game.items) {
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

function makeDirectory(dirPath) {
    if (CONFIG.DEV_MODE) return
    fs.mkdirSync(dirPath, { recursive: true })
}

function copyFileKeepingDate(sourcePath, destPath, sourceStat) {
    if (CONFIG.DEV_MODE) return
    fs.copyFileSync(sourcePath, destPath)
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
    console.log(purpleText(`- Game: ${game.name}`))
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

function getInstallPaths(game, item) {
    const { sourcePath, destPath, displayName } = getItemPaths(game, item)
    let gamePath = sourcePath

    if (CONFIG.TEST_MODE) {
        const testBase = path.join(CONFIG.TEST_INSTALL_BASE_PATH, game.folderName || game.name, `source_${item.sourceIndex + 1}`)
        gamePath = path.join(testBase, item.targetPath)
    }

    return { storedPath: destPath, gamePath, displayName }
}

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

    itemsWithStatus.forEach(item => item._gameIsMod = game.isMod)

    await askOpenBackupFolder(itemsWithStatus)
    await askOpenSourceFolder(game)
}

async function runMenuCycle() {
    while (true) {
        const mode = await askMainMenu()
        if (!mode) break

        const game = await askGame(mode)
        if (!game) continue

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

process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR)
})

main()