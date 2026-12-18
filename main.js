//          #####Variables######
const maxshading = 90;
let m = 2;
const filterBy =
    [
        //{ property: 'essentiality', operator: '===', target: 'Essential' },
        //{property:'id',operator:'>=', target:0},
        //{property:'id', operator:'<=', target:200},
        //{property:'start', target:60800, operator:'<='},
        //{property:'end', target:118738, operator:'>='},
        //{property:'name', target:'tRNA-Met',operator:'==='}
        //{ property: 'numberOfW', operator: '>', target: 0 }
    ]
let size = 'proteomics' //What parameter determines the size of polygons
let shading = 'score' //What parameter determines the shading of polygons
const random_seed = 42;
const colors = {
    'SW.1': d3.lch(57.96, 80.01, 136.29), // green #2ca02c 122-140
    'SW.2': d3.lch(67.64, 86.08, 57.67), // orange #ff7f0e 50-70
    'SW.3': d3.lch(47.36, 80.14, 257.55), // blue #1f77b4 250-280 crhoma 60?
    'SW.4': d3.lch(47.68, 80.45, 35.08) // red #d62728 25-45
};
Promise.all([d3.csv('categories.csv'), d3.csv("geneData.csv"), d3.csv('geneCategories.csv'), d3.csv('segments.csv'),d3.json('mutationData.json'),d3.json('syn3A.json')]).then(([categories, geneData, geneCategories, segments, mutationData, proteinCodes]) => {
    //          #####Main Code######
    addSubstitutionData(geneData,proteinCodes,mutationData)
    setSlope(geneData, shading);
    const rootNode = createTree(geneData, geneCategories, categories, size)
    console.log(rootNode)
    drawVoronoiTree(rootNode, filterBy, shading);
    makeLegend(rootNode);
    renderGeneInfo();
    createGenomeMap(segments);
    listOptions();
    populateFilterOptions(geneData);
    d3.select('#add-filter').on('click', () => {
        const filter = {
            property: d3.select("#property").property("value"),
            operator: d3.select("#operator").property("value"),
            target: d3.select("#target").property("value")
        }
        console.log(filter.property)
        if (filter.property === "coordinates"){
            const coordinates = filter.target.split('..')
            const start = coordinates[0]
            const end = coordinates [1]
            const start_f = {
                property: 'start',
                operator: '>=',
                target: start
            }
            const end_f = {
                property: 'end',
                operator: '<=',
                target: end
            }
            filterBy.push(start_f)
            filterBy.push(end_f)
        }else{
        filterBy.push(filter)
    }
        const legendContainer = d3.select('#legend-head')
        legendContainer.append('p')
            .attr("class", "legend-subtitle")
            .attr('id', i)
            .style("font-weight", "bold")
            .on("click", (d) => {
                const filterIndex = filterBy.indexOf(filter)
                filterBy.splice(filterIndex, 1)
                d.target.remove();
            })
            .text(`(${filter.property} ${filter.operator} ${filter.target})`);
    }

    );
    d3.select("#redraw-map").on("click", () => {
        redrawMap(geneData,
            geneCategories,
            categories,
            filterBy,
            d3.select("#size-field").property("value"),
            d3.select("#shading-field").property("value"));
    });
});
//          #####Function definitions######
//              ###Heriarchy creation###
function createTree(geneData, geneCategories, categoryList, size) {
    const data = {
        type: 'root',
        name: 'Syn3 genome'
    };
    for (element of categoryList) {
        addToHierarchy(data, element.id, element.category, 'category');
    }
    addGeneCategory(geneData, geneCategories, categoryList);
    for (gene of geneData) {
        const weight = Number(gene?.[size] ?? 0) + 0.001 //0 dont work so need to add something (does not matter for lenght)
        addToHierarchy(data, gene.categories[0].id, gene.name, 'gene', gene.id, weight, gene)
    }
    removeEmptyCategories(data);
    return d3.hierarchy(data)
}
function addToHierarchy(data, SW, Name, type, locus = null, weight = null, geneInfo = null) {
    const idList = SW.split('.')
    idList.shift()
    let numList = []
    for (i of idList) {
        const x = parseInt(i) - 1;
        numList.push(x);
    }
    if (type === 'category') { numList.pop() }
    let pointer = data;
    for (i of numList) {
        pointer = pointer.children[i];
    }

    pointer.children ??= [] //creates a new layer if non existent
    switch (type) {
        case 'category':
            pointer.children.push({ type: 'category', id: SW, name: Name });
            break;
        case 'gene':
            pointer.children.push({ type: 'gene', id: locus, name: Name, weight: weight, geneInfo: geneInfo });
    }
}
function addGeneCategory(geneData, geneCategories, categoryList) {
    for (gene of geneData) {
        const categories = geneCategories.filter(cat => cat.locus === gene.locus);
        for (category of categories) {
            category.priority = categoryList.find(cat => cat.id === category.id).priotity
        }
        gene.categories = categories.sort((a, b) =>
            parseInt(a.priority) - parseInt(b.priority) || a.id.localeCompare(b.id));
    }
}
function removeEmptyCategories(node) {
    if (!node.children) return false;

    node.children = node.children.filter(child => {
        if (child.type === 'gene') return true;
        return removeEmptyCategories(child);
    });

    return node.type === 'root' || node.children.length > 0;
}
//              ###VoronoiTreemap creation###
function drawVoronoiTree(rootNode, filterBy = null, shading) {
    if (filterBy) {
        for (const element of filterBy) {
            filterTree(rootNode, element.property, element.target, element.operator)
        }
    }
    rootNode.sum(weightAccessor)
    drawHistogram(rootNode.leaves().map(d => d.data.geneInfo),shading);
    addColorLeafs(rootNode);
    const voronoiTreemap = d3.voronoiTreemap().clip([
        [0, 0],
        [0, 100],
        [100, 100],
        [100, 0]
    ]).prng(d3.randomLcg(random_seed)); // seed generation of map
    voronoiTreemap(rootNode);

    const svg = d3.select("body").select("#voronoiTreemap")
        .append("svg")
        .attr("width", "min(90vw, 90vh, 900px)")
        .attr("height", "min(90vw, 90vh, 900px)")
        .attr("viewBox", '0 0 100 100')

    drawTiles(rootNode, svg, shading);

    drawBorders(rootNode, svg);

}
function weightAccessor(d) {
    return d.weight;
}
function leafColoring(leaf, shading) {
    const hue = leaf.parent.data.color.h;
    const chroma = leaf.parent.data.color.c; //+ (parseInt(leaf.data.geneInfo.numberOfW) * 2)
    let lightness;
    switch (leaf.data.geneInfo?.[shading]) {
        case "Essential":
            lightness = leaf.parent.data.color.l;
            break;
        case "Possibly essential":
            lightness = leaf.parent.data.color.l - 10;
            break;
        case "Quasi essential":
            lightness = leaf.parent.data.color.l -20;
            break;
        case "Possibly non essential":
            lightness = leaf.parent.data.color.l - 30;
            break;
        case "Non essential":
            lightness = leaf.parent.data.color.l - 40;
            break;
        case "Not a Mycoplasma gene":
            lightness = leaf.parent.data.color.l - 50;
            break;
        default:
            lightness = leaf.parent.data.color.l - (Number(leaf.data.geneInfo?.[shading] ?? 0) * m); // adjust lightness based on number of W's
    }
    const color = d3.lch(lightness, chroma, hue);
    return color;
}
function addColorLeafs(rootNode) {
    for (element of rootNode.children) {
        const subgroups = element.descendants().filter( //find all lowest level subgroups
            node => node.children?.some(child => child.data.type === "gene") // that only contain leaves
        );
        const branchColor = colors[element.data.id]
        const step = 60 / subgroups.length;
        let i = 0;
        subgroups.sort(() => Math.random(random_seed) - 0.5) // randomize the order of the subgroups
        for (subelement of subgroups) {
            const chroma = branchColor.c + (i * step) - (step * (subgroups.length - 1) / 2); // center the hues around the branch color
            subelement.data.color = d3.lch(branchColor.l, chroma, branchColor.h);
            i++;
        }
    }
}
function onTileClick(event, d, shading) {
    const borders = d3.select("body").select("#voronoiTreemap").select(".category-borders").selectAll("path");
    borders.attr("stroke", "#000")
    const svg = d3.select("body").select("#voronoiTreemap").select("svg")
    const tile = d3.select(event.currentTarget);
    const isHighlighted = tile.classed("highlighted");
    svg.selectAll('path.highlighted')
        .classed("highlighted", false)
        .style("fill", d => leafColoring(d, shading));
    d3.select('.genome-map').selectAll('path.gene').remove()
    if (isHighlighted) {
        tile.classed("highlighted", false)
            .style("fill", leafColoring(d, shading));
        renderGeneInfo();
    } else {
        tile.classed("highlighted", true)
            .style("fill", "#ffff00");
        displayGeneInfo(d.data.geneInfo);
        const geneArc = d3.arc()
            .innerRadius(60)
            .outerRadius(90)
            .startAngle(geneCoordinatesToAngle(d.data.geneInfo.start))
            .endAngle(geneCoordinatesToAngle(d.data.geneInfo.end));
        // draw the gene on the genome map
        drawGene(geneArc, "#ffff00", d.data.geneInfo);
    }
}
function drawTiles(rootNode, svg, shading) {
    svg.selectAll("path")
        .data(rootNode.leaves().filter(d => d.data.type === "gene")) // filter out non/genes
        .join("path")
        .attr("id", d => `${d.data.type}-${d.data.id}`)
        .attr("data-name", d => d.data.name)
        .attr("d", d => `${d3.line()(d.polygon)}Z`)
        .style("fill", d => leafColoring(d, shading))
        .on("click", (event, d) => onTileClick(event, d, shading));
}
function drawBorders(rootNode, svg) {
    svg.append("g")
        .attr("class", "category-borders")
        .selectAll("path")
        .data(rootNode.descendants())
        .join("path")
        .attr("d", d => `${d3.line()(d.polygon)}Z`)
        .attr('id', d => d.data.name)
        .attr("fill", "none")
        .attr("stroke", "#000")
        .attr("stroke-width", d => 1 / (d.depth ** 1.2))
        .attr("stroke-linejoin", "round");
    svg.selectAll('.category-borders path[id="Syn3 genome"]').attr("stroke-width", 2);
}
//              ###Tree filtering###
function keepEssentiality(node, essentiality) {
    if (node.data.type === "gene") {
        return node.data.geneInfo.essentiality === essentiality;
    }

    if (!node.children) return node.data.type === "root";

    node.children = node.children.filter(child =>
        keepEssentiality(child, essentiality)
    );

    return node.data.type === "root" || node.children.length > 0;
}
function compareValues(value1, value2, operator) {
    switch (operator) {
        case "===": return String(value1) === String(value2);
        case "!==": return String(value1) !== String(value2);
        case ">": return Number(value1) > Number(value2);
        case "<": return Number(value1) < Number(value2);
        case ">=": return Number(value1) >= Number(value2);
        case "<=": return Number(value1) <= Number(value2);
    }
}
function filterTree(node, property, target, operator) {
    if (node.data.type === "gene") {
        return compareValues(node.data.geneInfo[property], target, operator);
    }

    if (!node.children) return node.data.type === "root";

    node.children = node.children.filter(child =>
        filterTree(child, property, target, operator)
    );

    return node.data.type === "root" || node.children.length > 0;
}
//                  ###Legend display###
function makeLegend(rootNode) {
    const legendContainer = d3.select("#legend");
    legendContainer.selectAll('*').remove();
    legendContainer.append('div').attr('id', 'legend-head')
        .append('p')
        .attr("class", "legend-title")
        .on("click", () => { drawBranch(rootNode) })
        .text("Syn3 Genome");
    renderFilterLegend(filterBy);

    const legend = legendContainer
        .append("div")
        .attr("class", "legend-list");

    rootNode.children.forEach(category => {
        addLegendCategory(legend, category, category.data.id);
    });
    const metabolismLabel = d3.selectAll(".legend-label")
        .filter(function () {
            return d3.select(this).text() === "Metabolism";
        });
    metabolismLabel.text("Metabolism ")
    const metabolismHref = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname) // checks if its hosted locally or remotely
        ? "/Metabolism/" // if its local keeps old behaviour
        : `${window.location.protocol}//${window.location.hostname}/Metabolism/`; //if its remote changes href to remove port number

    metabolismLabel.append("a")
        .attr("href", metabolismHref)
        .text("(Metabolic Map)");
}
function addLegendCategory(container, category, topCategoryId) {
    const subcategories = (category.children || [])
        .filter(child => child.data.type === "category");
    const item = container.append(subcategories.length ? "details" : "div")
        .attr("class", "legend-category");
    const label = subcategories.length ? item.append("summary") : item;

    label.append("span")
        .attr("class", "legend-swatch")
        .style("background-color", category.data.color || colors[topCategoryId]);
    label.append("span")
        .attr("class", "legend-label")
        .on('click', () => { drawBranch(category) })
        .text(category.data.name);

    subcategories.forEach(child => {
        addLegendCategory(item, child, topCategoryId);
    });
}
//                  ###Gene info display###
function renderGeneInfo() {
    d3.select('#gene_info').selectAll("*").remove();
    const geneInfoContainer = d3.select("#gene_info");
    geneInfoContainer.append("h2")
        .attr("class", "gene-info-title")
        .text("Gene Information");
    geneInfoContainer.append("h3")
        .attr('Class', 'gene-info-content')
        .text('Click on a gene to see its information');
}
function displayGeneInfo(geneInfo) {

    d3.select('#gene_info').selectAll(".gene-info-content").remove();
    console.log(geneInfo);
    const geneInfoContainer = d3.select("#gene_info");
    geneInfoContainer.append("a")
        .attr("class", "gene-info-content")
        .attr("target", "_blank")
        .attr("href", "https://synwiki.uni-goettingen.de/v1/gene?keyword=" + geneInfo.id)
        .append("h2")
        .text(geneInfo.name);
    geneInfoContainer.append("h4")
        .attr("class", "gene-info-content")
        .text(geneInfo.locus);
    for (category of geneInfo.categories) {
        geneInfoContainer.append("p")
            .attr("class", "gene-info-content")
            .text(`Category: ${category.category} (${category.id})`);
    }
    geneInfoContainer.append("p")
        .attr("class", "gene-info-content")
        .text(`Annotation: ${geneInfo.annotation}`);
    geneInfoContainer.append("p")
        .attr("class", "gene-info-content")
        .text(`# of W: ${geneInfo.numberOfW} - ∑ Mutation scores: ${geneInfo.score}`);
    for (const trp of geneInfo.mutations ?? []){
        bestMutation = findBestMutation(trp.scores)
        geneInfoContainer.append('p')
        .attr("class", "gene-info-content")
        .text(`W${trp.position}${bestMutation.aa} ${bestMutation.score}`);
    }
    geneInfoContainer.append("p")
        .attr("class", "gene-info-content")
        .text(`Average copies per cell: ${Number(geneInfo.proteomics) === 0 && geneInfo.proteomics !== "" ? "Not in the found in JCVI proteome" : geneInfo.proteomics}`);
    geneInfoContainer.append("p")
        .attr("class", "gene-info-content")
        .text(`Coordinates: ${geneInfo.coordinates}`);
    geneInfoContainer.append("p")
        .attr("class", "gene-info-content")
        .text(`Essentiality: ${geneInfo.essentiality}`);
}
function displayBranchInfo(categoryName, geneCount, Wcount, Scount) {
    d3.select('#gene_info').selectAll(".gene-info-content").remove();
    const geneInfoContainer = d3.select("#gene_info");
    geneInfoContainer.append("h2")
        .attr("class", "gene-info-content")
        .text(categoryName);
    geneInfoContainer.append("h3")
        .attr("class", "gene-info-content")
        .text(`Genes: ${geneCount}`);
    geneInfoContainer.append("h3")
        .attr("class", "gene-info-content")
        .text(`Total W: ${Wcount}`);
    geneInfoContainer.append("h3")
        .attr("class", "gene-info-content")
        .text(`Total gene score: ${Scount}`);
}
//                  ###Genome map###
function createGenomeMap(segments) {
    // Create the SVG container
    const genomeMap = d3.select('body')
        .append('svg')
        .attr('class', 'genome-map')
        .attr('viewBox', '-100 -100 200 200');
    genomeMap.on("dblclick", () => {
        focusOnGenome().catch(error => {
            console.error("Unable to fullscreen the genome map.", error);
        });
    });
    const genomeViewport = genomeMap.append('g')
        .attr('class', 'genome-viewport');
    const genomeContent = genomeViewport.append('g')
        .attr('class', 'genome-content');
    const zoomFocus = [0, -89];

    let rotation = 0;

    const formatValue = d3.formatPrefix(",.0", 10000);
    const groupTick = genomeContent.append("g")
        .selectAll()
        .data(ticks(10000))
        .join("g")
        .attr("transform", d => `rotate(${d.angle * 180 / Math.PI - 90}) translate(60,0)`);

    groupTick.append("line")
        .attr("stroke", "currentColor")
        .attr("x2", -3)
        .attr("stroke-width", 0.5);

    groupTick.selectAll("line")
        .filter(d => d.value % 100000 === 0)
        .attr("x2", -6)
        .attr("stroke-width", 1);

    groupTick
        .filter(d => d.value % 100000 === 0)
        .append("text")
        .attr('font-size', "5px")
        .attr("x", -18)
        .attr("dy", ".35em")
        .attr("transform", d => d.angle > Math.PI ? "translate(9)" : null)
        .attr("text-anchor", d => d.angle > Math.PI ? "end" : null)
        .text(d => formatValue(d.value));

    genomeMap.call(
        d3.zoom()
            .filter(event => event.type === 'wheel')
            .scaleExtent([1, 3.5])
            .on('zoom', event => {
                const scale = event.transform.k;
                genomeViewport.attr(
                    'transform',
                    d3.zoomIdentity
                        .translate(
                            zoomFocus[0] * (1 - scale),
                            zoomFocus[1] * (1 - scale)
                        )
                        .scale(scale)
                );
            })
    ).call(
        d3.drag()
            .on('drag', event => {
                rotation += event.dx * 0.5;
                genomeContent.attr('transform', `rotate(${rotation})`);
            })
    );

    // Define the full genome arc 
    for (segment of segments) {
        const startAngle = geneCoordinatesToAngle(segment.start);
        let endAngle = geneCoordinatesToAngle(segment.end);
        if (endAngle < startAngle) endAngle += 2 * Math.PI;
        const genome = d3.arc()
            .innerRadius(60)
            .outerRadius(90)
            .startAngle(startAngle)
            .endAngle(endAngle);
        // Draw the full genome arc 
        genomeContent.append('path')
            .attr('d', genome())
            .attr('class', 'genome-path')
            .attr('fill', '#aaaa');
        if (parseInt(segment.num) % 2 === 0) { //draw it again if segment number is even
            genomeContent.append('path')
                .attr('d', genome())
                .attr('class', 'genome-path')
                .attr('fill', '#9999');
        }
    }
}
function drawGene(geneArc, color, geneInfo, shading) {
    d3.select('.genome-content')
        .append('path')
        .attr('class', 'gene')
        .attr('id', geneInfo?.id)
        .attr('d', geneArc())
        .attr('fill', color)
        .on('click', event => { //only allow one gene to be highlited from branches
            d3.select('.genome-content').selectAll('path.gene').filter(function () { //find all yellow colored genes (there should only be one) 
                return d3.select(this).style('fill') === 'rgb(255, 255, 0)'; // style returns colors in rgb so its compared to yellow in rgb
            }).style("fill", null); // remove the styling (this returns the original fill color as that is added as an attribute and not a style)
            displayGeneInfo(geneInfo);
            d3.select(event.currentTarget).style('fill', '#ffff00')
            const map = d3.select("#voronoiTreemap svg");
            map.selectAll('path.highlighted')
                .classed("highlighted", false)
                .style("fill", d => leafColoring(d, shading));
            const geneTile = map.select(`path[id="gene-${geneInfo.id}"]`);
            geneTile
                .classed("highlighted", true)
                .style("fill", "#ffff00");
        });
}
function geneCoordinatesToAngle(pos) {
    const genomeLength = 543379;
    const angle = (pos / genomeLength) * 2 * Math.PI;
    return angle;
}
function drawBranch(category) {
    const borders = d3.select("body").select("#voronoiTreemap").select(".category-borders").selectAll("path");
    borders.attr("stroke", "#000")
    const categoryBorders = borders.filter(d => d.data.name === category.data.name);
    categoryBorders
        .attr("stroke", "#fffb00")
        .raise();
    d3.select('.genome-content').selectAll('path.gene').remove()
    let Wcount = 0;
    let Scount = 0;
    let geneCount = 0;
    for (const leaf of category.leaves()) {
        if (leaf.data.type === "gene") {
            const geneArc = d3.arc()
                .innerRadius(60)
                .outerRadius(90)
                .startAngle(geneCoordinatesToAngle(leaf.data.geneInfo.start))
                .endAngle(geneCoordinatesToAngle(leaf.data.geneInfo.end));
            drawGene(geneArc, leafColoring(leaf, shading), leaf.data.geneInfo);
            geneCount++;
            Wcount += parseInt(leaf.data.geneInfo.numberOfW);
            Scount += parseInt(leaf.data.geneInfo?.score ?? 0)
        }
    }
    displayBranchInfo(category.data.name, geneCount, Wcount, Scount);
}
function ticks(step) {
    const k = 2 * Math.PI / 543379;
    return d3.range(0, 543379, step).map(value => {
        return { value: value, angle: value * k + 0 };
    });
}
//                  ###Input handeling###
function listOptions() {
    const sizeOptions = ['length', 'proteomics', 'numberOfW', 'score'];
    d3.select("#size-field")
        .selectAll("option")
        .data(sizeOptions)
        .join("option")
        .attr("value", d => d)
        .text(d => d)
        .property("selected", d => d === size);

    const shadingOptions = [
        { value: 'length', label: 'length' },
        { value: 'proteomics', label: 'proteomics' },
        { value: 'numberOfW', label: 'numberOfW' },
        { value: 'score', label: 'score' },
        { value: 'essentiality', label: 'Essentiality' }
    ];
    d3.select("#shading-field")
        .selectAll("option")
        .data(shadingOptions)
        .join("option")
        .attr("value", d => d.value)
        .text(d => d.label)
        .property("selected", d => d.value === shading);
}
function populateFilterOptions(geneData) {
    const properties = geneData.columns;
    d3.select("#property")
        .selectAll("option")
        .data(properties)
        .join("option")
        .attr("value", d => d)
        .text(d => d);
    const operators = ["===", "!==", ">", "<", ">=", "<="]
    d3.select("#operator")
        .selectAll("option")
        .data(operators)
        .join("option")
        .attr("value", d => d)
        .text(d => d);

}
function setSlope(geneData, shading) {
    if (shading === 'essentiality') return;
    const values = geneData
        .map(gene => gene[shading])
        .map(Number)
    m = maxshading / (d3.max(values) - d3.min(values));
    console.log(m);
}
function redrawMap(geneData, geneCategories, categoryList, filterBy, size, shading) {
    d3.select("body").select("#voronoiTreemap")
        .selectAll('*').remove()
    setSlope(geneData, shading);
    const rootNode = createTree(geneData, geneCategories, categoryList, size)
    
    try {
        drawVoronoiTree(rootNode, filterBy, shading)
    } catch (error) {
        d3.select("body").select("#voronoiTreemap")
            .append('h1')
            .text('No datapoint fits all filters')
            .style('color', 'red')
            .style("text-align", "center")
    }
    makeLegend(rootNode)
}
function renderFilterLegend(filterBy) {
    const legendContainer = d3.select('#legend-head')
    for (const i in filterBy) {
        const filter = filterBy[i]
        legendContainer.append('p')
            .attr("class", "legend-subtitle")
            .attr('id', i)
            .style("font-weight", "normal")
            .on("click", (d) => {
                const filterIndex = filterBy.indexOf(filter)
                filterBy.splice(filterIndex, 1)
                d.target.remove();
            })
            .text(`(${filter.property} ${filter.operator} ${filter.target})`);
    }
}
function drawHistogram(data, field) { //AI need to check and clean up
    if (!Array.isArray(data)) {
        throw new TypeError("Histogram data must be an array.");
    }
    if (typeof field !== "string" || field.length === 0) {
        throw new TypeError("Histogram field must be a non-empty string.");
    }

    const values = data.filter((d) => {
        const value = d?.[field];
        const number = Number(value);
        return value !== null && value !== undefined && String(value).trim() !== "" &&
            Number.isFinite(number) && number >= 0;
    });
    const maxValue = d3.max(values, (d) => Number(d[field]));
    const binEnd = Math.floor(maxValue ?? 0) + 1;
    const maxBins = 30;
    const bins = d3.bin()
        .value((d) => Number(d[field]))
        .domain([0, binEnd])
        .thresholds(maxBins)
        (values);

    const width = 640;
    const height = 400;
    const marginTop = 20;
    const marginRight = 20;
    const marginBottom = 55;
    const marginLeft = 55;
    const x = d3.scaleLinear()
        .domain(bins.length ? [bins[0].x0, bins[bins.length - 1].x1] : [0, 1])
        .range([marginLeft, width - marginRight]);
    const y = d3.scaleLinear()
        .domain([0, d3.max(bins, (d) => d.length) || 1])
        .nice()
        .range([height - marginBottom, marginTop]);
    const meanValue = d3.mean(values, (d) => Number(d[field]));
    d3.select('svg.histogram').remove()
    const svg = d3.select("body")
        .append("svg")
        .attr("class", "histogram")
        .attr("width", width)
        .attr("height", height)
        .attr("viewBox", `0 0 ${width} ${height}`);

    svg.append("g")
        .attr("fill", "steelblue")
        .selectAll("rect")
        .data(bins)
        .join("rect")
        .attr("x", (d) => x(d.x0) + 1)
        .attr("width", (d) => Math.max(0, x(d.x1) - x(d.x0) - 1))
        .attr("y", (d) => y(d.length))
        .attr("height", (d) => y(0) - y(d.length));

    if (meanValue !== undefined) {
        const meanOnRight = meanValue > binEnd / 2;
        svg.append("line")
            .attr("class", "mean-line")
            .attr("x1", x(meanValue))
            .attr("x2", x(meanValue))
            .attr("y1", marginTop)
            .attr("y2", height - marginBottom)
            .attr("stroke", "crimson")
            .attr("stroke-dasharray", "4 3")
            .attr("stroke-width", 2);

        svg.append("text")
            .attr("class", "mean-label")
            .attr("x", x(meanValue) + (meanOnRight ? -6 : 6))
            .attr("y", marginTop + 12)
            .attr("fill", "crimson")
            .attr("text-anchor", meanOnRight ? "end" : "start")
            .text(`Mean: ${d3.format(".2f")(meanValue)}`);
    }

    svg.append("g")
        .attr("transform", `translate(0,${height - marginBottom})`)
        .call(d3.axisBottom(x).tickValues(bins.map(d => (d.x0 + d.x1) / 2)))
        .call((g) => g.append("text")
            .attr("x", width - marginRight)
            .attr("y", marginBottom - 10)
            .attr("fill", "currentColor")
            .attr("text-anchor", "end")
            .text(field));

    svg.append("g")
        .attr("transform", `translate(${marginLeft},0)`)
        .call(d3.axisLeft(y))
        .call((g) => g.append("text")
            .attr("x", -marginLeft + 5)
            .attr("y", marginTop)
            .attr("fill", "currentColor")
            .attr("text-anchor", "start")
            .text("Frequency"));

    if (values.length === 0) {
        svg.append("text")
            .attr("x", width / 2)
            .attr("y", height / 2)
            .attr("text-anchor", "middle")
            .text(`No non-negative numeric data for "${field}"`);
    }

    return svg.node();
}
function addSubstitutionData(geneData, sequenceData, mutationData){
    for (const gene of geneData){
        const locus = gene.locus
        const hit = sequenceData.filter((d)=>d.locus_tag===locus)
        const len = hit.length
        const check1 = len !== 1
        if (check1){
            console.log(gene.sequence);
            continue
        }
        const sequence = hit[0]?.sequence
        gene.sequence = sequence
        const check2 = (sequence[0] !== "M")
        if(check2){
            console.log("Not 1 hit",hit,sequence,gene.id)
            continue
        }
        gene.protein_id = hit[0].protein_id
        gene.sequence = sequence
        let trp = 0
        for (i of sequence){
            if(i==="W"){trp++}
        }
        gene.numberOfW = trp;
    }
    for (const gene of geneData){
         const numOfW = Number(gene.numberOfW)
        const proteinCode = gene.protein_id
        if (numOfW === 0){
            console.log(numOfW)
            continue}
        const hits = mutationData.filter((d)=>d.protein_code===proteinCode)
        const len = hits.length
        if (len !== numOfW){console.log('mismatched trp:', numOfW, len, gene)}
        const check1 = len === 0
        if(check1){
            console.log("Not hits",hits)
        }else{
            gene.mutations = hits;
            let score = 0
            for (const trp of gene.mutations ?? []){
                score += findBestMutation(trp.scores).score
            }
            gene.score = score
        }
    }
}
function findBestMutation(scores){
    for ([aaKey, aa] of Object.entries(scores)){
      if(aa.composite_rank === 1){
        return {'score':aa.composite_score,'aa':aaKey}
      }  
    }
}
function focusOnGenome(){ //AI added
    const genomeMap = document.querySelector(".genome-map");
    if (!genomeMap) {
        throw new Error("The genome map is not available.");
    }

    if (document.fullscreenElement === genomeMap) {
        return document.exitFullscreen();
    }

    if (!document.fullscreenEnabled || typeof genomeMap.requestFullscreen !== "function") {
        throw new Error("Fullscreen is not supported by this browser.");
    }
    return genomeMap.requestFullscreen();
}
// ///-----------TESTING CENTER---------////////
// // import models in console
// const geneData = await d3.csv('geneData.csv')
// const categories = await d3.csv('categories.csv')
// const geneCategories = await d3.csv('geneCategories.csv')
// const proteinCodes = await d3.json('Syn3A.json')
// const mutationData = await d3.json('mutationData.json')
function debugGene(boundry , color){
    const geneArc = d3.arc()
            .innerRadius(60)
            .outerRadius(100)
            .startAngle(geneCoordinatesToAngle(boundry-100))
            .endAngle(geneCoordinatesToAngle(boundry+100));
    d3.select('.genome-content')
        .append('path')
        .attr('class', 'boundry')
        .attr('d', geneArc())
        .attr('fill', color)
}
function drawSegmentBoundries(segment,cut_vector,color){
for (i in segment){
    if (cut_vector[i]){ 
        debugGene(segment[i],color)
    }
}
}
const segment_2 = [ 68607, 72965,75655,76843,78305,83359,84471,88303,96558,97644,100057,103252,104968,108798,118308]
let vector = [1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1]
const pink = '#ff00aa'
const green = '#00ff00'
drawSegmentBoundries(segment_2,vector,pink)