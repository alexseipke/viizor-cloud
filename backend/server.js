const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');
const { exec } = require('child_process');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Configuración de Multer para uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '../data/uploads');
        fs.ensureDirSync(uploadDir);
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}-${file.originalname}`;
        cb(null, uniqueName);
    }
});

const upload = multer({ 
    storage,
    limits: { fileSize: 500 * 1024 * 1024 }, // 500MB limit
    fileFilter: (req, file, cb) => {
        const allowedExtensions = ['.las', '.laz'];
        const fileExtension = path.extname(file.originalname).toLowerCase();
        
        if (allowedExtensions.includes(fileExtension)) {
            cb(null, true);
        } else {
            cb(new Error('Solo se permiten archivos .las y .laz'));
        }
    }
});

// Rutas estáticas
app.use('/potree', express.static(path.join(__dirname, '../potree')));
app.use('/data/converted', express.static(path.join(__dirname, '../data/converted')));

// ============================================================================
// ENDPOINTS BÁSICOS ÚNICAMENTE
// ============================================================================

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'OK',
        timestamp: new Date().toISOString()
    });
});

// Upload y conversión de nubes de puntos
app.post('/upload', upload.single('pointcloud'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No se subió ningún archivo' });
        }

        const fileId = uuidv4();
        const originalName = req.file.originalname;
        const uploadedFilePath = req.file.path;
        
        // Crear directorio de salida para la nube convertida
        const outputDir = path.join(__dirname, '../data/converted', fileId);
        fs.ensureDirSync(outputDir);
        
        // Ejecutar PotreeConverter
        const converterPath = path.join(__dirname, '../PotreeConverter/build/PotreeConverter');
        const command = `"${converterPath}" "${uploadedFilePath}" -o "${outputDir}" --overwrite`;
        
        exec(command, async (error, stdout, stderr) => {
            try {
                // Eliminar archivo temporal después de la conversión
                fs.removeSync(uploadedFilePath);
                
                if (error) {
                    console.error('Error en conversión:', error);
                    return res.status(500).json({ 
                        error: 'Error en la conversión del archivo',
                        details: stderr 
                    });
                }
                
                // Crear HTML del viewer personalizado
                const viewerHtml = generateViewerHTML(originalName, fileId);
                const viewerPath = path.join(outputDir, 'index.html');
                fs.writeFileSync(viewerPath, viewerHtml);
                
                // Guardar metadata
                const metadata = {
                    id: fileId,
                    originalName,
                    uploadDate: new Date().toISOString(),
                    viewerUrl: `/data/converted/${fileId}/index.html`,
                    potreeUrl: `/data/converted/${fileId}/`
                };
                
                const metadataPath = path.join(outputDir, 'metadata.json');
                fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));
                
                res.json({
                    success: true,
                    fileId,
                    originalName,
                    viewerUrl: `/data/converted/${fileId}/index.html`,
                    message: 'Archivo convertido exitosamente'
                });
                
            } catch (cleanupError) {
                console.error('Error en cleanup:', cleanupError);
                res.status(500).json({ error: 'Error en el procesamiento final' });
            }
        });
        
    } catch (error) {
        console.error('Error en upload:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Listar nubes convertidas
app.get('/clouds', (req, res) => {
    try {
        const convertedDir = path.join(__dirname, '../data/converted');
        
        if (!fs.existsSync(convertedDir)) {
            return res.json([]);
        }
        
        const clouds = [];
        const folders = fs.readdirSync(convertedDir);
        
        folders.forEach(folder => {
            const folderPath = path.join(convertedDir, folder);
            const metadataPath = path.join(folderPath, 'metadata.json');
            
            if (fs.existsSync(metadataPath)) {
                try {
                    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
                    clouds.push(metadata);
                } catch (e) {
                    console.error(`Error reading metadata for ${folder}:`, e);
                }
            }
        });
        
        // Ordenar por fecha de subida (más recientes primero)
        clouds.sort((a, b) => new Date(b.uploadDate) - new Date(a.uploadDate));
        
        res.json(clouds);
        
    } catch (error) {
        console.error('Error listing clouds:', error);
        res.status(500).json({ error: 'Error al listar nubes' });
    }
});

// Eliminar nube específica
app.delete('/clouds/:id', (req, res) => {
    try {
        const { id } = req.params;
        const cloudDir = path.join(__dirname, '../data/converted', id);
        
        if (!fs.existsSync(cloudDir)) {
            return res.status(404).json({ error: 'Nube no encontrada' });
        }
        
        // Eliminar directorio completo
        fs.removeSync(cloudDir);
        
        res.json({ success: true, message: 'Nube eliminada exitosamente' });
        
    } catch (error) {
        console.error('Error deleting cloud:', error);
        res.status(500).json({ error: 'Error al eliminar nube' });
    }
});

// Demo info
app.get('/demo-info', (req, res) => {
    try {
        const demoConfigPath = path.join(__dirname, '../data/demo-config.json');
        
        if (!fs.existsSync(demoConfigPath)) {
            return res.json({ hasDemo: false });
        }
        
        const demoConfig = JSON.parse(fs.readFileSync(demoConfigPath, 'utf8'));
        res.json({ 
            hasDemo: true, 
            fileId: demoConfig.fileId,
            originalName: demoConfig.originalName,
            setAt: demoConfig.setAt
        });
        
    } catch (error) {
        console.error('Error getting demo info:', error);
        res.json({ hasDemo: false });
    }
});

// Configurar demo
app.post('/set-demo', (req, res) => {
    try {
        const { fileId, originalName } = req.body;
        
        if (!fileId || !originalName) {
            return res.status(400).json({ error: 'fileId y originalName son requeridos' });
        }
        
        // Verificar que la nube existe
        const cloudDir = path.join(__dirname, '../data/converted', fileId);
        if (!fs.existsSync(cloudDir)) {
            return res.status(404).json({ error: 'Nube no encontrada' });
        }
        
        const demoConfig = {
            fileId,
            originalName,
            setAt: new Date().toISOString()
        };
        
        const demoConfigPath = path.join(__dirname, '../data/demo-config.json');
        fs.writeFileSync(demoConfigPath, JSON.stringify(demoConfig, null, 2));
        
        res.json({ 
            success: true, 
            message: 'Demo configurado exitosamente',
            demoConfig 
        });
        
    } catch (error) {
        console.error('Error setting demo:', error);
        res.status(500).json({ error: 'Error al configurar demo' });
    }
});

// ============================================================================
// FUNCIONES AUXILIARES
// ============================================================================

function generateViewerHTML(originalName, fileId) {
    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="description" content="Viizor - Visualizador de Nubes de Puntos">
    <meta name="author" content="Viizor">
    <meta name="keywords" content="webgl, lidar, point cloud, 3d, viewer">
    <title>Viizor - ${originalName}</title>
    
    <link rel="stylesheet" type="text/css" href="/potree/build/potree/potree.css">
    <link rel="stylesheet" type="text/css" href="/potree/libs/jquery-ui/jquery-ui.min.css">
    <link rel="stylesheet" type="text/css" href="/potree/libs/openlayers3/ol.css">
    <link rel="stylesheet" type="text/css" href="/potree/libs/spectrum/spectrum.css">
    <link rel="stylesheet" type="text/css" href="/potree/libs/jstree/themes/mixed/style.css">
</head>

<body>
    <script src="/potree/libs/jquery/jquery-3.1.1.min.js"></script>
    <script src="/potree/libs/spectrum/spectrum.js"></script>
    <script src="/potree/libs/jquery-ui/jquery-ui.min.js"></script>
    <script src="/potree/libs/other/BinaryHeap.js"></script>
    <script src="/potree/libs/tween/tween.min.js"></script>
    <script src="/potree/libs/d3/d3.js"></script>
    <script src="/potree/libs/proj4/proj4.js"></script>
    <script src="/potree/libs/openlayers3/ol.js"></script>
    <script src="/potree/libs/i18next/i18next.js"></script>
    <script src="/potree/libs/jstree/jstree.js"></script>
    <script src="/potree/build/potree/potree.js"></script>
    <script src="/potree/libs/plasio/js/laslaz.js"></script>

    <!-- Potree container -->
    <div class="potree_container" style="position: absolute; top: 0px; left: 0px; width: 100%; height: 100%; margin: 0px; padding: 0px; overflow: hidden;">
        <div id="potree_render_area" style="background-image: url('/potree/build/potree/resources/images/background_galaxy.jpg');"></div>
        <div id="potree_sidebar_container"></div>
    </div>

    <script>
        window.viewer = new Potree.Viewer(document.getElementById("potree_render_area"));
        
        viewer.setEDLEnabled(false);
        viewer.setFOV(60);
        viewer.setPointBudget(5*1000*1000);
        viewer.setBackground("gradient");
        viewer.loadSettingsFromURL();
        
        viewer.setDescription("Visualizador Viizor - ${originalName}");
        
        viewer.loadGUI(() => {
            viewer.setLanguage("es");
            $("#menu_appearance").next().show();
            $("#menu_tools").next().show();
            $("#menu_scene").next().show();
            viewer.toggleSidebar();
        });

        Potree.loadPointCloud("/data/converted/${fileId}/metadata.json", "${originalName}", e => {
            let scene = viewer.scene;
            let pointcloud = e.pointcloud;
            let material = pointcloud.material;
            
            material.size = 1;
            material.minSize = 3;
            material.pointSizeType = Potree.PointSizeType.ATTENUATED;
            material.shape = Potree.PointShape.CIRCLE;
            
            scene.addPointCloud(pointcloud);
            viewer.fitToScreen();
        });
    </script>
</body>
</html>`;
}

// ============================================================================
// INICIO DEL SERVIDOR
// ============================================================================

app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
});

module.exports = app;
