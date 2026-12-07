/**
 * ============================================================================
 * 📖 GUIA DE USO DO DATABASE.JSON
 * ============================================================================
 * 
 * Este script lê as configurações do ficheiro `database.json`.
 * Sempre que quiseres adicionar um jogo novo ou alterar um caminho, 
 * só precisas de editar o JSON. O código JavaScript não precisa de ser alterado!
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
 * "saveBase": 
 *   A pasta principal onde o jogo guarda os dados no teu PC.
 *   *Dica:* Podes usar `%USERPROFILE%` e o script substitui automaticamente.
 * 
 * "folderName": 
 *   A pasta base do jogo dentro do repositório de backups (Modo Normal).
 *   Ex: "Single Player Games/Story/Hogwarts Legacy".
 * 
 * "isMod": 
 *   (Opcional) Se for `true`, o jogo inteiro é tratado como um Mod. 
 *   Ele vai para a pasta de Mods (MODS_BASE_PATH) em vez do GitHub.
 * 
 * "items": 
 *   Uma lista (array) com as pastas e ficheiros específicos que queres copiar.
 * 
 * ----------------------------------------------------------------------------
 * 📦 O QUE SIGNIFICA CADA VARIÁVEL (NÍVEL DO ITEM)
 * ----------------------------------------------------------------------------
 * 
 * "type": 
 *   Diz ao script se é uma pasta ("folder") ou um ficheiro ("file").
 * 
 * "targetPath": 
 *   O caminho da pasta/ficheiro dentro do `saveBase` do jogo. 
 * 
 * "saveBase": 
 *   (Opcional) Usado se um item específico estiver numa pasta de ORIGEM 
 *   diferente da pasta principal do jogo.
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
 * ----------------------------------------------------------------------------
 * 💡 EXEMPLO PRÁTICO: O JOGO "VALHEIM" (TODOS OS CENÁRIOS)
 * ----------------------------------------------------------------------------
 * 
 * Este exemplo mostra como lidar com saves normais, configs de mods, 
 * e origens diferentes, tudo num só ID.
 * 
 * {
 *     "id": 9,
 *     "name": "Valheim",
 *     "saveBase": "C:/Users/ChouKpop/AppData/LocalLow", // Origem padrão (Saves)
 *     "folderName": "Single Player Games/Survival/Valheim", // Destino padrão (Saves)
 *     "isMod": false, // O jogo principal é um save normal
 *     
 *     "items": [
 *         // 1. CENÁRIO NORMAL: Vai para a pasta de saves padrão
 *         { 
 *             "type": "folder", 
 *             "path": "IronGate/Valheim/characters_local" 
 *         },
 *         
 *         // 2. CENÁRIO NORMAL: Vai para a pasta de saves padrão
 *         { 
 *             "type": "folder", 
 *             "path": "IronGate/Valheim/worlds_local" 
 *         },
 *         
 *         // 3. CENÁRIO COMPLEXO: Origem diferente + Destino de Mod + Subpasta
 *         {
 *             "type": "folder",
 *             // A origem não está no saveBase do jogo, então usamos um saveBase customizado
 *             "saveBase": "C:/Users/ChouKpop/AppData/Roaming/r2modmanPlus-local/Valheim/profiles/Modpack ChouKpop/BepInEx",
 *             "targetPath": "config",
 *             // Força este item a ir para a pasta de Mods (TEST_MODS_BASE_PATH)
 *             "isMod": true, 
 *             // Dentro da pasta do jogo, coloca numa subpasta chamada CONFIGS
 *             "subFolder": "CONFIGS" 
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

const dbPath = path.join(__dirname, 'database.json')
const parsedDb = JSON.parse(fs.readFileSync(dbPath, 'utf8'))

const database = (() => {
    const gamesList = (parsedDb.games || []).map(g => ({ ...g, _category: 'games' }))
    const modsList = (parsedDb.mods_configs || []).map(g => ({ ...g, _category: 'mods_configs' }))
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

function printSectionTitle(title) {
    // CHANGE COLORS
    console.log(dimText('// =========================================='))
    // CHANGE COLORS
    console.log(dimText('// ') + purpleText(title))
    // CHANGE COLORS
    console.log(dimText('// =========================================='))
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

function getItemPaths(game, item, saveBase) {
    const itemSaveBase = item.saveBase ? item.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE) : saveBase
    const sourcePath = path.resolve(itemSaveBase, item.targetPath)
    const itemName = path.basename(sourcePath)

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

    return { sourcePath, destPath, itemName, repoBase }
}

async function askGameId() {
    console.clear()
    // CHANGE COLORS
    console.log(purpleText('==========================================='))
    // CHANGE COLORS
    console.log(purpleText('           GAME SAVES BACKUP'))
    // CHANGE COLORS
    console.log(purpleText('===========================================\n'))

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
    const baseSave = game.saveBase ? game.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE) : ""

    for (const item of game.items) {
        const itemSaveBase = item.saveBase
            ? item.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
            : baseSave

        const fullSavePath = path.resolve(itemSaveBase, item.targetPath)
        const exists = fs.existsSync(fullSavePath)

        if (exists) {
            // CHANGE COLORS
            console.log(cyanText(`    ${fullSavePath}`))
            // CHANGE COLORS
            console.log(greenText(`    [OK] Folder found\n`))
        } else {
            // CHANGE COLORS
            console.log(cyanText(`    ${fullSavePath}`))
            // CHANGE COLORS
            console.log(redText(`    [ERROR] Folder not found\n`))
            allExist = false
        }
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
    const saveBase = game.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
    const itemsWithStatus = []

    console.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    console.log(yellowText('[CHECKING BACKUP ITEMS]\n'))

    for (let i = 0; i < game.items.length; i++) {
        const item = game.items[i]
        const { sourcePath, destPath, itemName } = getItemPaths(game, item, saveBase)
        const exists = checkIfItemHasContent(destPath, item.type)

        itemsWithStatus.push({ ...item, sourcePath, destPath, itemName, exists })

        if (exists) {
            // CHANGE COLORS
            console.log(greenText(`[${i + 1}] [${item.type.toUpperCase()}] ${itemName} - EXISTS`))
            // CHANGE COLORS
            console.log(cyanText(`    ${destPath}`))
        } else {
            // CHANGE COLORS
            console.log(redText(`[${i + 1}] [${item.type.toUpperCase()}] ${itemName} - NOT FOUND`))
            // CHANGE COLORS
            console.log(cyanText(`    ${destPath}`))
        }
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
            const shouldDelete = await askYesNoKey(yellowText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.itemName}`) + '\n' + dimText('Delete?'), 'n')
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
            console.log(redText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.itemName} - NOT FOUND`))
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

function copyWithProgress(source, dest) {
    const totalFiles = fs.statSync(source).isDirectory() ? countFiles(source) : 1
    const printProgress = createProgressPrinter(totalFiles)
    let copiedFiles = 0

    const copyRecursive = (sourcePath, destPath) => {
        const sourceStat = fs.statSync(sourcePath)
        if (sourceStat.isDirectory()) {
            if (!fs.existsSync(destPath)) fs.mkdirSync(destPath, { recursive: true })
            for (const entryName of fs.readdirSync(sourcePath)) {
                copyRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName))
            }
        } else {
            fs.copyFileSync(sourcePath, destPath)
            // Keep the original mtime, so the next ADD run can trust it
            fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
            copiedFiles++
            printProgress(copiedFiles)
        }
    }

    printProgress(0, true)
    copyRecursive(source, dest)
    clearProgressLine()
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
            fs.mkdirSync(destPath, { recursive: true })
            const sourceEntries = fs.readdirSync(sourcePath)

            for (const entryName of sourceEntries) {
                syncRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName))
            }

            const sourceEntrySet = new Set(sourceEntries)
            for (const backupEntryName of fs.readdirSync(destPath)) {
                if (!sourceEntrySet.has(backupEntryName)) report.onlyInBackup++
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
            fs.mkdirSync(path.dirname(destPath), { recursive: true })
            fs.copyFileSync(sourcePath, destPath)
            fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
            if (comparison.isNew) report.newFiles++
            else report.changedFiles++
        } else {
            report.unchangedFiles++
            if (comparison.verifiedByHash) {
                // Same content, only the date differed: align it so the hash is not needed next time
                fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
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
            console.log(color(`- [${index + 1}] ${item.type} ${item.itemName} - ${action}`))
        })
    }
    // CHANGE COLORS
    console.log(dimText('\n===========================================\n'))

    if (toDelete.length > 0) {
        // CHANGE COLORS
        console.log(yellowText('[DELETING...]'))
        for (const item of toDelete) {
            if (fs.existsSync(item.destPath)) {
                fs.rmSync(item.destPath, { recursive: true, force: true })
                // CHANGE COLORS
                console.log(redText(`- [${item.itemName}] Deleted`))
            } else {
                // CHANGE COLORS
                console.log(yellowText(`- [${item.itemName}] Not found`))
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
                console.log(dimText(`[${item.itemName}] Skipped (KEEP)\n`))
                continue
            }

            if (!fs.existsSync(item.sourcePath)) {
                // CHANGE COLORS
                console.log(redText(`[${item.itemName}] ERROR: Source not found`))
                continue
            }

            const destDir = path.dirname(item.destPath)
            if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true })

            // CHANGE COLORS
            console.log(purpleText(`[${item.type.toUpperCase()}] ${item.itemName}`))
            // CHANGE COLORS
            console.log(cyanText(`    From: ${item.sourcePath}`))
            // CHANGE COLORS
            console.log(cyanText(`    To:   ${item.destPath}`))

            try {
                if (item.action === 'ADD') {
                    const report = syncWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    console.log(greenText('    [OK] Synced'))
                    // CHANGE COLORS
                    console.log(dimText(`    New: ${report.newFiles} | Changed: ${report.changedFiles} | Unchanged: ${report.unchangedFiles} (${report.verifiedByHash} verified by hash)`))
                    if (report.onlyInBackup > 0) {
                        // CHANGE COLORS
                        console.log(dimText(`    Only in backup (not touched): ${report.onlyInBackup}`))
                    }
                    console.log('')
                } else {
                    copyWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    console.log(greenText('    [OK] Copied\n'))
                }
            } catch (err) {
                // CHANGE COLORS
                console.log(redText(`    [FAILED] ${err.message}\n`))
            }
        }
    }

    // CHANGE COLORS
    console.log(greenText('[PROCESS FINISHED]'))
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
        const baseSave = game.saveBase ? game.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE) : "";
        if (baseSave && fs.existsSync(baseSave)) {
            const windowsPath = baseSave.replace(/\//g, '\\');
            exec(`explorer "${windowsPath}"`);
        } else {
            // CHANGE COLORS
            console.log(redText('    [ERROR] Source folder (saveBase) not found on disk.'));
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