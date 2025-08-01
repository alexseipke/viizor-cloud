        let currentCloudId = null;
let isEditingName = false;
        let viewer = null;
        let currentTool = null;
        let isViewerLoaded = false;
        let measurementCount = 0;

        function updateStatus(message) {
            document.getElementById('viewerStatus').textContent = message;
        }

        function uploadCloud() {
            document.getElementById('fileUpload').click();
        }

        function showTrialModal() {
            document.getElementById("trialModal").style.display = "flex";
        }

        function closeTrialModal() {
            document.getElementById("trialModal").style.display = "none";
        }

        function acceptTrial() {
            document.getElementById("trialModal").style.display = "none";
            document.getElementById("fileUpload").click();
        }

        function handleFileUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            processFile(file);
        }

        function processFile(file) {
            if (!file.name.toLowerCase().endsWith('.las') && !file.name.toLowerCase().endsWith('.laz')) {
                alert('Error: Solo se permiten archivos .las y .laz');
                return;
            }

            const formData = new FormData();
            formData.append('pointcloud', file);
            updateStatus('Subiendo y convirtiendo...');

            fetch('/api/upload', {
                method: 'POST',
                body: formData
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                    updateStatus('Cargando nube...');
                    loadConvertedCloud(data.fileId, data.originalName);
                } else {
                    updateStatus('Error: ' + data.error);
                }
            })
            .catch(error => {
                updateStatus('Error subiendo archivo');
            });
        }

        function loadConvertedCloud(fileId, originalName) {
            currentCloudId = fileId;

            function setupProfileListener() {
                if (viewer && viewer.scene) {
                    viewer.scene.addEventListener("profile_added", (event) => {
                        let profile = event.profile;
                        if (profile && profile.points.length >= 2) {
                            setTimeout(() => {
                currentProfile = profile; // Solo asignar sin abrir panel
                            }, 300);
                        }
                    });
                }
            }

            document.getElementById('uploadArea').classList.add('hidden');
            document.getElementById('potree_render_area').classList.remove('hidden');

            try {
                viewer = new Potree.Viewer(document.getElementById("potree_render_area"));
                viewer.setEDLEnabled(false);
                viewer.setFOV(60);
                viewer.setPointBudget(5_000_000);
                viewer.setBackground("black");

                viewer.loadGUI(() => {
                    viewer.setLanguage('en');

                    // OCULTAR SIDEBAR COMPLETAMENTE después de que cargue
                    setTimeout(() => {
                        $('#potree_sidebar_container').hide();
                        $('.potree_sidebar_container').hide();
                        $('.potree-sidebar').hide();
                        $('div[id*="sidebar"]').hide();
                        $('div[class*="sidebar"]').hide();
                        $('.potree_menu_toggle').hide();
                        $('#potree_menu_toggle').hide();
                        $('div[class*="menu_toggle"]').hide();
                        $('.hamburger-menu').hide();
                        $('.menu-toggle').hide();
                        $('.panel').hide();
                        $('.panel-body').hide();
                        $('.panel-header').hide();
                    }, 100);

                    viewer.setControls(viewer.earthControls);
                });

                const cloudPath = `/viewer/${fileId}/metadata.json`;

                Potree.loadPointCloud(cloudPath, originalName, e => {
                    let scene = viewer.scene;
                    let pointcloud = e.pointcloud;
                    let material = pointcloud.material;
                    material.size = 1;
                    material.minSize = 3;
                    material.pointSizeType = Potree.PointSizeType.ATTENUATED;
                    material.shape = Potree.PointShape.CIRCLE;
                    scene.addPointCloud(pointcloud);
                    viewer.fitToScreen();

                    isViewerLoaded = true;

                    // Auto-abrir ventana 2D cuando se complete un perfil
                    viewer.scene.addEventListener("profile_added", (event) => {
                        let profile = event.profile;

                        if (!viewer.profileWindow) {
                            viewer.profileWindow = new Potree.ProfileWindow(viewer);
                            viewer.profileWindowController = new Potree.ProfileWindowController(viewer);
                        }

                        viewer.profileWindow.show();

                        setTimeout(() => {
                            let profileWindow = document.getElementById("profile_window");
                            if (profileWindow) {
                                profileWindow.style.position = "fixed";
                                profileWindow.style.bottom = "0";
                                profileWindow.style.left = "350px";
                                profileWindow.style.right = "0";
                                profileWindow.style.top = "auto";
                                profileWindow.style.width = "auto";
                                profileWindow.style.height = "300px";
                                profileWindow.style.margin = "0";
                                profileWindow.style.border = "none";
                                profileWindow.style.borderTop = "2px solid #3B82F6";
                                profileWindow.style.boxShadow = "0 -4px 20px rgba(0,0,0,0.15)";
                                profileWindow.style.zIndex = "500";
                                profileWindow.style.transform = "none";
                                profileWindow.style.removeProperty("transform");

                                let titlebar = document.getElementById("profile_titlebar");
                                if (titlebar) {
                                    titlebar.style.background = "linear-gradient(135deg, #3B82F6 0%, #8B5CF6 100%)";
                                    titlebar.style.color = "white";
                                    titlebar.style.height = "40px";
                                    titlebar.style.cursor = "ns-resize";
                                }

                                let selectionProps = document.getElementById("profileSelectionProperties");
                                if (selectionProps) {
                                    selectionProps.style.display = "none !important";
                                    selectionProps.style.visibility = "hidden";
                                }
                            }
                        }, 100);
                        viewer.profileWindowController.setProfile(profile);
                        updateStatus(`📈 Perfil completado - Ventana 2D abierta`);
                    });

                    setupProfileListener();
                    updateStatus(`✅ ${originalName} cargada • Herramientas listas`);
                });

            } catch (error) {
                updateStatus('Error inicializando visor');
                console.error(error);
            }
        }

        // Tool management
        function toggleCard(cardHeader) {
            const card = cardHeader.parentElement;
            const content = card.querySelector('.card-content');
            const icon = cardHeader.querySelector('.expand-icon');

            content.classList.toggle('expanded');
            icon.classList.toggle('expanded');
        }

        function activateTool(toolName) {
            if (!viewer || !isViewerLoaded) {
                updateStatus('⚠️ Espera a que se cargue la nube');
                return;
            }

            // Deactivate current tool
            document.querySelectorAll('.tool-item').forEach(item => {
                item.classList.remove('active');
            });

            // Activate new tool
            document.querySelector(`[data-tool="${toolName}"]`).classList.add('active');
            currentTool = toolName;

            // Activate REAL Potree tool
            activatePotreeTool(toolName);
        }

        function activatePotreeTool(toolName) {
            if (!viewer || !isViewerLoaded) return;

            try {
                let measurement;

                switch(toolName) {
                    case 'distance':
                        if (viewer.measuringTool) {
                            measurement = viewer.measuringTool.startInsertion({
                                showDistances: true,
                                showArea: false,
                                closed: false,
                                name: `Distancia ${++measurementCount}`
                            });
                            updateStatus('📏 Herramienta Distancia activada - Haz clic en dos puntos');
                        }
                        break;

                    case 'area':
                        if (viewer.measuringTool) {
                            measurement = viewer.measuringTool.startInsertion({
                                showDistances: false,
                                showArea: true,
                                closed: true,
                                name: `Área ${++measurementCount}`
                            });
                            updateStatus('📐 Herramienta Área activada - Haz clic para crear polígono');
                        }
                        break;

                    case 'height':
                        if (viewer.measuringTool) {
                            measurement = viewer.measuringTool.startInsertion({
                                showDistances: false,
                                showHeight: true,
                                closed: false,
                                name: `Altura ${++measurementCount}`
                            });
                            updateStatus('📊 Herramienta Altura activada - Haz clic en dos puntos');
                        }
                        break;

                    case 'angle':
                        if (viewer.measuringTool) {
                            measurement = viewer.measuringTool.startInsertion({
                                showDistances: false,
                                showAngles: true,
                                closed: false,
                                name: `Ángulo ${++measurementCount}`
                            });
                            updateStatus('📐 Herramienta Ángulo activada - Haz clic en tres puntos');
                        }
                        break;

                    case 'annotation':
                        updateStatus('📍 Haz clic en la nube de puntos para colocar anotación');
                        // Función temporal para crear anotación en centro
                        if (viewer && viewer.scene && viewer.scene.pointclouds.length > 0) {
                            const pointcloud = viewer.scene.pointclouds[0];
                            const bbox = pointcloud.boundingBox; const center = { x: (bbox.min.x + bbox.max.x) / 2, y: (bbox.min.y + bbox.max.y) / 2, z: (bbox.min.z + bbox.max.z) / 2 };
                            const newAnnotation = new Potree.Annotation({
                                position: [center.x, center.y, center.z + 10],
                                title: `Anotación ${Date.now()}`,
                                description: "Haz clic para editar"
                            });
                            viewer.scene.annotations.add(newAnnotation);
                            if (typeof updateAnnotationsList === "function") updateAnnotationsList();
                            updateStatus('📍 Anotación creada en centro de nube');
                        }
                        break;

                    case 'point':
                        if (viewer.measuringTool) {
                            measurement = viewer.measuringTool.startInsertion({
                                showDistances: false,
                                showAngles: false,
                                showCoordinates: true,
                                showArea: false,
                                closed: true,
                                maxMarkers: 1,
                                name: `Punto ${++measurementCount}`
                            });
                            updateStatus('📍 Herramienta Punto activada - Haz clic para marcar');
                        }
                        break;

                    case 'profile':
                        if (viewer.profileTool) {
                            let profile = viewer.profileTool.startInsertion();
                            updateStatus("📈 Herramienta Perfil activada - Haz clic para crear puntos, clic derecho para finalizar");

                            let domElement = viewer.renderer.domElement;
                            let rightClickInterceptor = (e) => {
                                if (e.button === 2) {
                                    e.preventDefault();
                                    if (profile.points.length >= 2) {
                                        setTimeout(() => {
                                            let profileInScene = viewer.scene.profiles.find(p => p === profile);
                                            if (profileInScene) {
                                                currentProfile = profile; // Solo asignar sin abrir panel
                                            }
                                        }, 200);
                                    }
                                    domElement.removeEventListener("mouseup", rightClickInterceptor);
                                }
                            };
                            domElement.addEventListener("mouseup", rightClickInterceptor);
                        }
                        break;

                    case 'volume':
                        if (viewer.volumeTool) {
                            viewer.volumeTool.startInsertion();
                            updateStatus('📦 Herramienta Volumen activada - Dibuja una caja');
                        }
                        break;

                    default:
                        updateStatus(`🔧 ${toolName} activada`);
                }

                if (measurement) {
                    setTimeout(() => { if (!document.querySelector('input[type="text"]')) updateMeasurementsList(); updateAnnotationsList(); }, 500);
                }

            } catch (error) {
                console.log('Tool activation error:', error);
                updateStatus(`🔧 ${toolName} activada (modo básico)`);
            }
        }

        function updateMeasurementsList() {
            if (isEditingName) return;
            if (!viewer || !viewer.scene) return;

            const measurementsList = document.getElementById('measurementsList');
            const measurements = viewer.scene.measurements;

            if (measurements.length === 0) {
                measurementsList.innerHTML = `
                    <p style="color: #9ca3af; font-size: 15px; text-align: center; padding: 20px;">
                        No hay mediciones.<br>
                        Usa las herramientas para empezar.
                    </p>
                `;
                return;
            }

            measurementsList.innerHTML = measurements.map((measurement, index) => {
                let value = '';
                if (measurement.getArea && measurement.getArea() > 0) {
                    const area = measurement.getArea().toFixed(2);
                    const perimeter = measurement.getTotalDistance ? measurement.getTotalDistance().toFixed(2) : "N/A";
                    value = `Área: ${area} m² | Perímetro: ${perimeter} m`;
                } else if (measurement.getTotalDistance && measurement.getTotalDistance() > 0) {
                    value = `Distancia: ${measurement.getTotalDistance().toFixed(2)} m`;
                }

                return `
                    <div class="measurement-item">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span onclick="editMeasurementName(this, ${index})" style="cursor: pointer; padding: 2px 4px; border-radius: 3px;" onmouseover="this.style.background='rgba(59, 130, 246, 0.1)'" onmouseout="this.style.background='transparent'">${measurement.name || `Medición ${index + 1}`}</span>
                            <div style="display: flex; gap: 4px;"><button onclick="exportMeasurement(${index})" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="download" style="width: 12px; height: 12px;"></i></button><button onclick="toggleMeasurementVisibility(${index}, this)" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="eye" style="width: 12px; height: 12px;"></i></button><button onclick="removeMeasurement(${index})" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="trash-2" style="width: 12px; height: 12px;"></i></button></div>
                        </div>
                        ${value ? `<div class="measurement-value">${value}</div>` : ''}
                    </div>
                `;
            }).join('');
            lucide.createIcons();

            // Cleanup al cerrar navegador
            window.addEventListener("beforeunload", () => {
                if (currentCloudId) {
                    fetch(`/api/cleanup/${currentCloudId}`, {method: "DELETE"});
                }
            });

        function updateAnnotationsList() {
            if (isEditingName) return;
            if (!viewer || !viewer.scene || !viewer.scene.annotations) return;

            const annotationsList = document.getElementById("annotationsList");
            const annotations = viewer.scene.annotations.children;

            if (annotations.length === 0) {
                annotationsList.innerHTML = `
                    <p style="color: #9ca3af; font-size: 15px; text-align: center; padding: 20px;">
                        No hay anotaciones.<br>
                        Usa las herramientas para empezar.
                    </p>
                `;
                return;
            }

            annotationsList.innerHTML = annotations.map((annotation, index) => {
                const title = annotation._title || `Anotación ${index + 1}`;
                const description = annotation._description ? `<div style="color: #9ca3af; font-size: 11px;">${annotation._description}</div>` : "";

                return `
                    <div class="annotation-item">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <div>
                                <span onclick="editAnnotationName(this, ${index})" style="cursor: pointer; padding: 2px 4px; border-radius: 3px;" onmouseover="this.style.background='rgba(59, 130, 246, 0.1)'" onmouseout="this.style.background='transparent'">${title}</span>
                                ${description}
                            </div>
                            <div style="display: flex; gap: 4px;"><button onclick="exportAnnotation(${index})" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="download" style="width: 12px; height: 12px;"></i></button><button onclick="toggleAnnotationVisibility(${index}, this)" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="eye" style="width: 12px; height: 12px;"></i></button><button onclick="removeAnnotation(${index})" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="trash-2" style="width: 12px; height: 12px;"></i></button></div>
                        </div>
                    </div>
                `;
            }).join("");
            lucide.createIcons();
        }

        window.editMeasurementName = function(element, index) {
            const currentName = element.textContent;
            const input = document.createElement("input");
            input.type = "text";
            input.value = currentName;
            input.style.cssText = "background: #1e293b; color: white; border: 1px solid #3b82f6; border-radius: 3px; padding: 2px 4px; font-size: 14px; width: 120px;";
            input.onblur = input.onkeydown = function(e) {
                if (e.type === "blur" || e.key === "Enter") {
                    const newName = input.value.trim() || currentName;
                    viewer.scene.measurements[index].name = newName;
                    element.textContent = newName;
                    element.style.display = "inline";
                    input.remove();
                    isEditingName = false;
                } else if (e.key === "Escape") {
                    element.style.display = "inline";
                    input.remove();
                    isEditingName = false;
                }
            };
            element.style.display = "none";
            element.parentNode.insertBefore(input, element);
            isEditingName = true;
            input.focus();
            input.select();
        }
        window.removeMeasurement = function(index) {
        window.exportMeasurement = function(index) {
            if (viewer && viewer.scene && viewer.scene.measurements[index]) {
                const measurement = viewer.scene.measurements[index];
                if (measurement.exportDXF) {
                    measurement.exportDXF();
                } else {
                    alert(`📊 Exportando medición ${index + 1} a DXF`);
                }
            }
        }
        window.toggleMeasurementVisibility = function(index, btn) {
            const measurement = viewer.scene.measurements[index];
            if (measurement) {
                measurement.visible = !measurement.visible;
                const icon = btn.querySelector("i");
                icon.setAttribute("data-lucide", measurement.visible ? "eye" : "eye-off");
                lucide.createIcons();
            }
        window.editAnnotationName = function(element, index) {
            const currentName = element.textContent;
            const input = document.createElement("input");
            input.type = "text";
            input.value = currentName;
            input.style.cssText = "background: #1e293b; color: white; border: 1px solid #3b82f6; border-radius: 3px; padding: 2px 4px; font-size: 14px; width: 120px;";
            input.onblur = input.onkeydown = function(e) {
                if (e.type === "blur" || e.key === "Enter") {
                    const newName = input.value.trim() || currentName;
                    viewer.scene.annotations.children[index]._title = newName;
                    element.textContent = newName;
                    element.style.display = "inline";
                    input.remove();
                    isEditingName = false;
                } else if (e.key === "Escape") {
                    element.style.display = "inline";
                    input.remove();
                    isEditingName = false;
                }
            };
            element.style.display = "none";
            element.parentNode.insertBefore(input, element);
            isEditingName = true;
            input.focus();
            input.select();
        }
        window.toggleAnnotationVisibility = function(index, btn) {
            const annotation = viewer.scene.annotations.children[index];
            if (annotation) {
                annotation.visible = !annotation.visible;
                const icon = btn.querySelector("i");
                icon.setAttribute("data-lucide", annotation.visible ? "eye" : "eye-off");
                lucide.createIcons();
            }
        }
        window.removeAnnotation = function(index) {
            if (viewer && viewer.scene && viewer.scene.annotations.children[index]) {
                viewer.scene.annotations.remove(viewer.scene.annotations.children[index]);
                updateAnnotationsList();
            }
        }
        window.exportAnnotation = function(index) {
            alert("📍 Función de exportar anotación disponible para usuarios registrados");
        }
        }
            if (viewer && viewer.scene && viewer.scene.measurements[index]) {
                viewer.scene.removeMeasurement(viewer.scene.measurements[index]);
                updateMeasurementsList(); updateAnnotationsList();
            }
        }
        }

        window.exportProfile = function(index) {
            alert(`📊 Exportando perfil ${index + 1}`);
        }
        window.toggleProfileVisibility = function(index, btn) {
            const profile = viewer.scene.profiles[index];
            if (profile) {
                profile.visible = !profile.visible;
                const icon = btn.querySelector("i");
                icon.setAttribute("data-lucide", profile.visible ? "eye" : "eye-off");
                lucide.createIcons();
            }
        }
        window.removeProfile = function(index) {
            if (confirm(`¿Eliminar perfil ${index + 1}?`)) {
                if (viewer && viewer.scene && viewer.scene.profiles[index]) {
                    viewer.scene.removeProfile(viewer.scene.profiles[index]);
                    window.updateProfilesList();
                }
            }
        }

        window.updateProfilesList = function() {
            if (!viewer || !viewer.scene) return;
            const profilesList = document.getElementById("profilesList");
            const profiles = viewer.scene.profiles;
            if (!profiles || profiles.length === 0) {
                profilesList.innerHTML = "Sin perfiles";
                return;
            }
            profilesList.innerHTML = profiles.map((profile, index) => {
                const name = profile.name || `Profile_${index + 1}`;
                const length = profile.getLength ? profile.getLength().toFixed(1) : "N/A";
                return `<div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; border-bottom: 1px solid rgba(255,255,255,0.05); color: #e5e7eb;"><div><div style="font-weight: 500;">${name}</div><div style="color: #9ca3af; font-size: 11px;">${length} m</div></div><div style="display: flex; gap: 4px;"><button onclick="exportProfile(${index})" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="download" style="width: 12px; height: 12px;"></i></button><button onclick="toggleProfileVisibility(${index}, this)" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="eye" style="width: 12px; height: 12px;"></i></button><button onclick="removeProfile(${index})" style="background: rgba(55,65,81,0.6); border: 1px solid rgba(75,85,99,0.4); color: #9ca3af; padding: 4px 6px; border-radius: 4px; cursor: pointer;"><i data-lucide="trash-2" style="width: 12px; height: 12px;"></i></button></div></div>`;
            }).join("");
            lucide.createIcons();
            
        }

        function clearAllMeasurements() {
            if (!viewer || !viewer.scene) return;

            if (confirm('¿Eliminar todas las mediciones?')) {
                viewer.scene.removeAllMeasurements();
                updateMeasurementsList(); updateAnnotationsList();
                updateStatus('🗑️ Mediciones eliminadas');
            }
        }

        // Keyboard shortcuts
        document.addEventListener('keydown', function(e) {
            if (e.ctrlKey && isViewerLoaded) {
                switch(e.key) {
                    case 'd': e.preventDefault(); activateTool('distance'); break;
                    case 'u': e.preventDefault(); activateTool('area'); break;
                    case 'h': e.preventDefault(); activateTool('height'); break;
                    case 'a': e.preventDefault(); activateTool('angle'); break;
                    case 'p': e.preventDefault(); activateTool('profile'); break;
                    case '.': e.preventDefault(); activateTool('point'); break;
                    case 'n': e.preventDefault(); activateTool('annotation'); break;
                    case 'v': e.preventDefault(); activateTool('volume'); break;
                }
            }
        });

        // Funciones Colaborar
        function shareView() { alert("🔗 Generando enlace para compartir..."); }
        function addComment() { alert("💬 Añadiendo comentario..."); }
        function startMeeting() { alert("📹 Iniciando reunión..."); }
        function exportTeam() { alert("📤 Enviando al equipo..."); }

        // Funciones Salida
        function exportCSV() { alert("📊 Exportando CSV..."); }
        function exportDXF() { alert("📐 Exportando DXF..."); }
        function exportPDF() { alert("📄 Generando PDF..."); }
        function exportAll() { alert("📦 Creando paquete completo..."); }

        function exportAnalysis() {
            if (!viewer || !viewer.scene || viewer.scene.measurements.length === 0) {
                alert('No hay mediciones para exportar');
                return;
            }

            const data = {
                timestamp: new Date().toISOString(),
                measurements: viewer.scene.measurements.map(m => ({
                    name: m.name,
                    type: m.showArea ? 'area' : m.showHeight ? 'height' : 'distance',
                    distance: m.getTotalDistance ? m.getTotalDistance() : null,
                    area: m.getArea ? m.getArea() : null,
                    points: m.points ? m.points.map(p => ({x: p.x, y: p.y, z: p.z})) : []
                }))
            };

            const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `viizor-analysis-${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            URL.revokeObjectURL(url);
        }

        // Profile Panel Functions
        let currentProfile = null;
        let profilePanelVisible = false;

        function showProfilePanel(profile) {
            currentProfile = profile;
            profilePanelVisible = true;
            document.getElementById("profilePanel").style.display = "flex";
            document.getElementById("profileName").textContent = profile.name;

            const widthSlider = document.getElementById("profileWidthSlider");
            const widthValue = document.getElementById("profileWidthValue");
            widthSlider.value = profile.getWidth();
            widthValue.textContent = `${profile.getWidth().toFixed(1)} m`;

            initializeProfileWindow();
            updateStatus(`📈 Perfil ${profile.name} abierto en panel 2D`);
        }

        function closeProfilePanel() {
            document.getElementById("profilePanel").style.display = "none";
            profilePanelVisible = false;
            currentProfile = null;

            if (viewer.profileWindow) {
                viewer.profileWindow.hide();
            }
        }

        function initializeProfileWindow() {
            if (!viewer.profileWindow) {
                viewer.profileWindow = new Potree.ProfileWindow(viewer);
                viewer.profileWindowController = new Potree.ProfileWindowController(viewer);
            }

            const profileViewer = document.getElementById("profileViewer");
            const potreeProfileElement = viewer.profileWindow.elRoot[0];

            if (potreeProfileElement && potreeProfileElement.parentNode !== profileViewer) {
                profileViewer.appendChild(potreeProfileElement);
                potreeProfileElement.style.width = "100%";
                potreeProfileElement.style.height = "100%";
                potreeProfileElement.style.position = "absolute";
            }

            viewer.profileWindow.show();

            setTimeout(() => {
                let profileWindow = document.getElementById("profile_window");
                if (profileWindow) {
                    profileWindow.style.position = "fixed";
                    profileWindow.style.bottom = "0";
                    profileWindow.style.left = "350px";
                    profileWindow.style.right = "0";
                    profileWindow.style.top = "auto";
                    profileWindow.style.width = "auto";
                    profileWindow.style.height = "300px";
                    profileWindow.style.margin = "0";
                    profileWindow.style.border = "none";
                    profileWindow.style.borderTop = "2px solid #3B82F6";
                    profileWindow.style.boxShadow = "0 -4px 20px rgba(0,0,0,0.15)";
                    profileWindow.style.zIndex = "500";
                    profileWindow.style.transform = "none";
                    profileWindow.style.removeProperty("transform");

                    let titlebar = document.getElementById("profile_titlebar");
                    if (titlebar) {
                        titlebar.style.background = "linear-gradient(135deg, #3B82F6 0%, #8B5CF6 100%)";
                        titlebar.style.color = "white";
                        titlebar.style.height = "40px";
                        titlebar.style.cursor = "ns-resize";
                    }

                    let selectionProps = document.getElementById("profileSelectionProperties");
                    if (selectionProps) {
                        selectionProps.style.display = "none !important";
                        selectionProps.style.visibility = "hidden";
                    }
                }
            }, 100);

            if (currentProfile) {
                viewer.profileWindowController.setProfile(currentProfile);
            }
        }

        function updateProfileWidth(value) {
            if (currentProfile) {
                currentProfile.setWidth(parseFloat(value));
                document.getElementById("profileWidthValue").textContent = `${parseFloat(value).toFixed(1)} m`;
                document.getElementById("profileWidthValueRight").textContent = `${parseFloat(value).toFixed(2)} m`;
            }
        }

        function rotateProfileCW() {
            if (currentProfile && viewer.profileWindowController) {
                $("#potree_profile_rotate_cw").click();
            }
        }

        function rotateProfileCCW() {
            if (currentProfile && viewer.profileWindowController) {
                $("#potree_profile_rotate_ccw").click();
            }
        }

        function moveProfileForward() {
            if (currentProfile && viewer.profileWindowController) {
                $("#potree_profile_move_forward").click();
            }
        }

        function moveProfileBackward() {
            if (currentProfile && viewer.profileWindowController) {
                $("#potree_profile_move_backward").click();
            }
        }

        // Auto-load demo
        async function loadDemoIfExists() {
            try {
                updateStatus('Verificando demo...');
                const response = await fetch('/api/demo-info');
                const demoInfo = await response.json();

                if (demoInfo.hasDemo) {
                    updateStatus('Cargando demo...');
                    loadConvertedCloud(demoInfo.fileId, demoInfo.originalName);
                } else {
                    updateStatus('Listo para cargar nube');
                    document.getElementById('uploadArea').innerHTML = `
                        <h2>Viizor - Cloud</h2>
                        <p>Arrastra un archivo .las/.laz aquí o haz clic para seleccionar</p>
                        <button class="demo-button" onclick="uploadCloud()">📤 Subir Nube</button>
                    `;
                }
            } catch (error) {
                updateStatus('Listo para cargar nube');
                console.log('No demo available');
            }
        }

        // Update measurements list periodically
        setInterval(() => {
            if (isViewerLoaded) {
                updateMeasurementsList(); if (typeof updateAnnotationsList === "function") updateAnnotationsList();
            }
        }, 2000);

        // Initialize
        document.addEventListener('DOMContentLoaded', function() {
            // Profile panel width slider
            document.getElementById("profileWidthSlider").addEventListener("input", function(e) {
                updateProfileWidth(e.target.value);
            });

            // Profile panel resizing
            let isResizing = false;
            document.getElementById("profileHeader").addEventListener("mousedown", function(e) {
                isResizing = true;
                document.addEventListener("mousemove", resizeProfilePanel);
                document.addEventListener("mouseup", stopResizing);
            });

            function resizeProfilePanel(e) {
                if (!isResizing) return;
                const panel = document.getElementById("profilePanel");
                const newHeight = window.innerHeight - e.clientY;
                if (newHeight >= 200 && newHeight <= window.innerHeight - 100) {
                    panel.style.height = newHeight + "px";
                }
            }

            function stopResizing() {
                isResizing = false;
                document.removeEventListener("mousemove", resizeProfilePanel);
                document.removeEventListener("mouseup", stopResizing);
            }

            lucide.createIcons();
            loadDemoIfExists();
        });
