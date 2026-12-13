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
 * "id":
 *   (Opcional) Se quiseres forçar um ID específico para o jogo (ex: 99 para
 *   garantir que fica no fim da lista), coloca "id". Se não colocares nada,
 *   o script gera automaticamente um ID sequencial (0, 1, 2...).
 *   O ID `0` fica normalmente com o TEST ENVIRONMENT (primeiro do JSON).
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
 * "sources": 
 *   Uma lista (array) com as pastas de ORIGEM do jogo. Cada elemento da lista
 *   tem o seu próprio "saveBase" e a sua própria lista de "items".
 *   Podes ter 1, 2 ou 10 sources, conforme o jogo precisar. A ordem da lista
 *   é a ordem em que aparecem no terminal.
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
 * (duas origens diferentes) num só ID.
 * 
 * {
 *     "id": 9,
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
 *   No menu aparecem numa secção separada, mas os IDs automáticos
 *   são partilhados com a lista "games" (nunca há colisões).
 *
 * Um jogo pode estar em "games" (o save) e outro objeto com o mesmo nome
 * em "mods_configs" (os mods desse jogo) — como o Palworld.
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
    TEST_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups`,
    TEST_MODS_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups/mods_configs`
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

    return { ...game, sources, items }
}

const database = (() => {
    const gamesList = (parsedDb.games || []).map(g => normalizeGame({ ...g, _category: 'games' }))
    const modsList = (parsedDb.mods_configs || []).map(g => normalizeGame({ ...g, _category: 'mods_configs' }))
    const all = [...gamesList, ...modsList]

    const reservedIds = new Set(
        all.filter(g => g.id !== undefined).map(g => g.id)
    )

    let nextAutoId = 0
    const getIdAuto = () => {
        while (reservedIds.has(nextAutoId)) nextAutoId++
        const id = nextAutoId
        reservedIds.add(id)
        nextAutoId++
        return id
    }

    return all.map(game => ({
        ...game,
        id: game.id !== undefined ? game.id : getIdAuto()
    }))
})()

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

async function askGameId() {
    console.clear()
    // CHANGE COLORS
    console.log(purpleText('==========================================='))
    // CHANGE COLORS
    console.log(purpleText('           GAME SAVES BACKUP'))
    // CHANGE COLORS
    console.log(purpleText('==========================================='))
    // DEV banner below the title, same layout as in printSectionTitle
    printDevBanner()
    console.log('')

    const maxNameLength = database.reduce((max, game) => Math.max(max, game.name.length), 0)
    const paddingWidth = Math.max(maxNameLength + 2, 25)

    const printSection = (title, category) => {
        const list = database
            .filter(g => g._category === category)
            .sort((a, b) => a.id - b.id)

        if (list.length === 0) return

        // CHANGE COLORS
        console.log(yellowText(`[${title}]`))
        list.forEach(game => {
            const itemCount = game.items.length
            const itemText = itemCount === 1 ? '1 item' : `${itemCount} items`
            const paddedName = game.name.padEnd(paddingWidth, ' ')

            // CHANGE COLORS
            console.log(`${cyanText(game.id.toString().padEnd(3))} ${paddedName} ${dimText(`(${itemText})`)}`)
        })
        console.log('')
    }

    printSection('GAMES', 'games')
    printSection('MODS / CONFIGS', 'mods_configs')

    // CHANGE COLORS
    const gameIdStr = await askText(yellowText('Game ID to back up (enter = exit):') + ' ')

    if (!gameIdStr) return null
    const gameId = parseInt(gameIdStr)
    return database.find(g => g.id === gameId) || null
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
        console.log(redText('    The script will now close.'))
        // CHANGE COLORS
        await askText(dimText('\nPress enter to exit...'))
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

async function askRunAgain() {
    // CHANGE COLORS
    const doAnother = await askYesNoKey(yellowText('Do you want to back up another game?'), 'n')
    return doAnother
}

async function runBackupCycle() {
    while (true) {
        console.clear()
        const game = await askGameId()

        if (!game) {
            console.log('')
            break
        }

        const folderExists = await checkGameFolder(game)
        if (folderExists) {
            // CHANGE COLORS
            const doCopy = await askYesNoKey(yellowText('Copy files to backup?'), 'y')
            const itemsWithStatus = await checkBackupItems(game)
            const toDelete = await askDeletePlan(itemsWithStatus, doCopy)

            await executeBackup(game, itemsWithStatus, toDelete, doCopy)

            // Adiciona a flag isMod do jogo aos items para o askOpenBackupFolder saber qual pasta abrir
            itemsWithStatus.forEach(item => item._gameIsMod = game.isMod);

            // Perguntas finais
            await askOpenBackupFolder(itemsWithStatus)
            await askOpenSourceFolder(game)
            const doAnother = await askRunAgain()

            if (!doAnother) {
                console.log('')
                break
            }
        } else {
            // CHANGE COLORS
            const tryAnother = await askYesNoKey(yellowText('Try another game?'), 'y')
            if (!tryAnother) {
                console.log('')
                break
            }
        }
    }
}

async function main() {
    try {
        await runBackupCycle()
    } catch (err) {
        // CHANGE COLORS
        console.error(redText(`\nErro inesperado: ${err.message}`))
        console.log('')
        process.exit(1)
    }
}

main()