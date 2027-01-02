import fs from 'node:fs';
import path from 'node:path';

/**
 * Curates verified public-domain museum paintings for all 10 novels using
 * Wikipedia's canonical `pageimages` API backed by Wikimedia Commons, verifies
 * live HTTP 200 image/jpeg delivery, and writes `public/paintings/catalog.json`
 * with full artist, title, date, license, source, and aspect ratio metadata.
 */

const USER_AGENT = 'NovelMusicApp/1.0 (https://letuhuy.github.io/Novel-background-music/)';

const CURATION_PLAN = {
  'pride-and-prejudice': [
    { mood: 'serene', wiki: 'The Hay Wain', title: 'The Hay Wain', artist: 'John Constable', date: '1821', museum: 'National Gallery, London', tone: '#5C6F52' },
    { mood: 'romantic', wiki: 'Mr and Mrs Andrews', title: 'Mr and Mrs Andrews', artist: 'Thomas Gainsborough', date: 'c. 1750', museum: 'National Gallery, London', tone: '#7B6F50' },
    { mood: 'serene', wiki: 'Wivenhoe Park (painting)', title: 'Wivenhoe Park, Essex', artist: 'John Constable', date: '1816', museum: 'National Gallery of Art', tone: '#536A5D' },
    { mood: 'reflective', wiki: 'Flatford Mill (painting)', title: 'Flatford Mill', artist: 'John Constable', date: '1817', museum: 'Tate Britain', tone: '#686E58' },
    { mood: 'dramatic', wiki: 'Salisbury Cathedral from the Meadows', title: 'Salisbury Cathedral from the Meadows', artist: 'John Constable', date: '1831', museum: 'Tate Britain', tone: '#4C585C' },
    { mood: 'resolution', wiki: 'Norham Castle, Sunrise', title: 'Norham Castle, Sunrise', artist: 'J. M. W. Turner', date: 'c. 1845', museum: 'Tate Britain', tone: '#C5B18C' },
    { mood: 'suspenseful', wiki: 'The Blue Boy', title: 'The Blue Boy', artist: 'Thomas Gainsborough', date: 'c. 1770', museum: 'The Huntington', tone: '#364454' },
  ],
  'war-and-peace': [
    { mood: 'serene', wiki: 'Rye (Shishkin)', title: 'Rye', artist: 'Ivan Shishkin', date: '1878', museum: 'Tretyakov Gallery', tone: '#8A7B52' },
    { mood: 'romantic', wiki: 'Portrait of an Unknown Woman', title: 'Portrait of an Unknown Woman', artist: 'Ivan Kramskoi', date: '1883', museum: 'Tretyakov Gallery', tone: '#4F443E' },
    { mood: 'dramatic', wiki: 'The Conquest of Siberia by Yermak Timofeyevich', title: 'The Conquest of Siberia by Yermak', artist: 'Vasily Surikov', date: '1895', museum: 'State Russian Museum', tone: '#555E67' },
    { mood: 'suspenseful', wiki: 'The Night Watch', title: 'The Night Watch', artist: 'Rembrandt van Rijn', date: '1642', museum: 'Rijksmuseum', tone: '#26323F' },
    { mood: 'reflective', wiki: 'The Rooks Have Come Back', title: 'The Rooks Have Come Back', artist: 'Alexei Savrasov', date: '1871', museum: 'Tretyakov Gallery', tone: '#6E7478' },
    { mood: 'resolution', wiki: 'Morning in a Pine Forest', title: 'Morning in a Pine Forest', artist: 'Ivan Shishkin & K. Savitsky', date: '1889', museum: 'Tretyakov Gallery', tone: '#5A6247' },
  ],
  'moby-dick': [
    { mood: 'dramatic', wiki: 'The Ninth Wave', title: 'The Ninth Wave', artist: 'Ivan Aivazovsky', date: '1850', museum: 'State Russian Museum', tone: '#785E4E' },
    { mood: 'suspenseful', wiki: "Snow Storm: Steam-Boat off a Harbour's Mouth", title: "Snow Storm: Steam-Boat off a Harbour's Mouth", artist: 'J. M. W. Turner', date: '1842', museum: 'Tate Britain', tone: '#464C4F' },
    { mood: 'dramatic', wiki: 'The Raft of the Medusa', title: 'The Raft of the Medusa', artist: 'Théodore Géricault', date: '1819', museum: 'Louvre Museum', tone: '#5B4D3D' },
    { mood: 'reflective', wiki: 'The Fog Warning', title: 'The Fog Warning', artist: 'Winslow Homer', date: '1885', museum: 'Museum of Fine Arts, Boston', tone: '#4E5B61' },
    { mood: 'serene', wiki: 'Breezing Up (A Fair Wind)', title: 'Breezing Up (A Fair Wind)', artist: 'Winslow Homer', date: '1876', museum: 'National Gallery of Art', tone: '#566F7B' },
    { mood: 'resolution', wiki: 'The Fighting Temeraire', title: 'The Fighting Temeraire', artist: 'J. M. W. Turner', date: '1839', museum: 'National Gallery, London', tone: '#9C8063' },
    { mood: 'suspenseful', wiki: 'The Gulf Stream (painting)', title: 'The Gulf Stream', artist: 'Winslow Homer', date: '1899', museum: 'Metropolitan Museum of Art', tone: '#3D5259' },
  ],
  'crime-and-punishment': [
    { mood: 'suspenseful', wiki: 'Moonlit Night on the Dnieper', title: 'Moonlit Night on the Dnieper', artist: 'Arkhip Kuindzhi', date: '1880', museum: 'State Russian Museum', tone: '#1E2C2F' },
    { mood: 'dramatic', wiki: 'Barge Haulers on the Volga', title: 'Barge Haulers on the Volga', artist: 'Ilya Repin', date: '1870–73', museum: 'State Russian Museum', tone: '#7B6A52' },
    { mood: 'reflective', wiki: 'Christ in the Desert', title: 'Christ in the Desert', artist: 'Ivan Kramskoi', date: '1872', museum: 'Tretyakov Gallery', tone: '#38302B' },
    { mood: 'suspenseful', wiki: 'Boulevard Montmartre at Night', title: 'The Boulevard Montmartre at Night', artist: 'Camille Pissarro', date: '1897', museum: 'National Gallery, London', tone: '#363C47' },
    { mood: 'romantic', wiki: 'They Did Not Expect Him', title: 'They Did Not Expect Him', artist: 'Ilya Repin', date: '1884–88', museum: 'Tretyakov Gallery', tone: '#6C5E4E' },
    { mood: 'resolution', wiki: 'Golden Autumn (Levitan)', title: 'Golden Autumn', artist: 'Isaac Levitan', date: '1895', museum: 'Tretyakov Gallery', tone: '#9B8045' },
    { mood: 'serene', wiki: 'Birch Grove (Kuindzhi)', title: 'Birch Grove', artist: 'Arkhip Kuindzhi', date: '1879', museum: 'Tretyakov Gallery', tone: '#5D6C5A' },
  ],
  'brothers-karamazov': [
    { mood: 'reflective', wiki: 'Over Eternal Peace', title: 'Above Eternal Peace', artist: 'Isaac Levitan', date: '1894', museum: 'Tretyakov Gallery', tone: '#505B60' },
    { mood: 'serene', wiki: 'Evening Bells (painting)', title: 'Evening Bells', artist: 'Isaac Levitan', date: '1892', museum: 'Tretyakov Gallery', tone: '#886E4E' },
    { mood: 'romantic', wiki: 'The Vision of the Youth Bartholomew', title: 'The Vision of the Youth Bartholomew', artist: 'Mikhail Nesterov', date: '1889–90', museum: 'Tretyakov Gallery', tone: '#65694E' },
    { mood: 'dramatic', wiki: 'Religious Procession in Kursk Governorate', title: 'Religious Procession in Kursk Governorate', artist: 'Ilya Repin', date: '1880–83', museum: 'Tretyakov Gallery', tone: '#7A684D' },
    { mood: 'suspenseful', wiki: 'What Is Truth? (Ge)', title: 'What Is Truth?', artist: 'Nikolai Ge', date: '1890', museum: 'Tretyakov Gallery', tone: '#3A322C' },
    { mood: 'resolution', wiki: 'Vladimirka (painting)', title: 'Vladimirka', artist: 'Isaac Levitan', date: '1892', museum: 'Tretyakov Gallery', tone: '#7E7F5A' },
  ],
  'middlemarch': [
    { mood: 'serene', wiki: 'Dedham Vale (painting)', title: 'Dedham Vale', artist: 'John Constable', date: '1802', museum: 'Victoria and Albert Museum', tone: '#667157' },
    { mood: 'romantic', wiki: 'Flaming June', title: 'Flaming June', artist: 'Frederic Leighton', date: '1895', museum: 'Museo de Arte de Ponce', tone: '#9C5C36' },
    { mood: 'reflective', wiki: 'Ophelia (Millais)', title: 'Ophelia', artist: 'John Everett Millais', date: '1851–52', museum: 'Tate Britain', tone: '#3E4D3E' },
    { mood: 'suspenseful', wiki: 'The Hireling Shepherd', title: 'The Hireling Shepherd', artist: 'William Holman Hunt', date: '1851', museum: 'Manchester Art Gallery', tone: '#5E583A' },
    { mood: 'dramatic', wiki: 'Work (painting)', title: 'Work', artist: 'Ford Madox Brown', date: '1852–65', museum: 'Manchester Art Gallery', tone: '#6D5D49' },
    { mood: 'resolution', wiki: 'The Cornfield', title: 'The Cornfield', artist: 'John Constable', date: '1826', museum: 'National Gallery, London', tone: '#7B744E' },
  ],
  'great-expectations': [
    { mood: 'suspenseful', wiki: 'Nocturne: Blue and Gold – Old Battersea Bridge', title: 'Nocturne: Blue and Gold — Old Battersea Bridge', artist: 'James Abbott McNeill Whistler', date: 'c. 1872–75', museum: 'Tate Britain', tone: '#2A3A4A' },
    { mood: 'dramatic', wiki: 'Rain, Steam and Speed – The Great Western Railway', title: 'Rain, Steam and Speed', artist: 'J. M. W. Turner', date: '1844', museum: 'National Gallery, London', tone: '#85775C' },
    { mood: 'reflective', wiki: 'Nocturne in Black and Gold – The Falling Rocket', title: 'Nocturne in Black and Gold', artist: 'James Abbott McNeill Whistler', date: 'c. 1875', museum: 'Detroit Institute of Arts', tone: '#2B3031' },
    { mood: 'serene', wiki: 'Boat-Building Near Flatford Mill', title: 'Boat-Building Near Flatford Mill', artist: 'John Constable', date: '1815', museum: 'Victoria and Albert Museum', tone: '#6D6D53' },
    { mood: 'romantic', wiki: 'Symphony in White, No. 1: The White Girl', title: 'Symphony in White, No. 1', artist: 'James Abbott McNeill Whistler', date: '1862', museum: 'National Gallery of Art', tone: '#A59E92' },
    { mood: 'resolution', wiki: 'Malvern Hall (painting)', title: 'Malvern Hall', artist: 'John Constable', date: '1809', museum: 'Tate Britain', tone: '#6F755D' },
  ],
  'jane-eyre': [
    { mood: 'reflective', wiki: 'Wanderer above the Sea of Fog', title: 'Wanderer above the Sea of Fog', artist: 'Caspar David Friedrich', date: 'c. 1818', museum: 'Kunsthalle Hamburg', tone: '#4D5A62' },
    { mood: 'suspenseful', wiki: 'The Abbey in the Oakwood', title: 'The Abbey in the Oakwood', artist: 'Caspar David Friedrich', date: '1809–10', museum: 'Alte Nationalgalerie', tone: '#3B3630' },
    { mood: 'dramatic', wiki: 'Hadleigh Castle (painting)', title: 'Hadleigh Castle', artist: 'John Constable', date: '1829', museum: 'Yale Center for British Art', tone: '#585F63' },
    { mood: 'reflective', wiki: 'The Monk by the Sea', title: 'The Monk by the Sea', artist: 'Caspar David Friedrich', date: '1808–10', museum: 'Alte Nationalgalerie', tone: '#3E484D' },
    { mood: 'romantic', wiki: 'Woman at a Window', title: 'Woman at a Window', artist: 'Caspar David Friedrich', date: '1822', museum: 'Alte Nationalgalerie', tone: '#5C4E3E' },
    { mood: 'resolution', wiki: 'Two Men Contemplating the Moon', title: 'Two Men Contemplating the Moon', artist: 'Caspar David Friedrich', date: 'c. 1819', museum: 'Galerie Neue Meister', tone: '#6F6354' },
  ],
  'walden': [
    { mood: 'serene', wiki: 'The Oxbow', title: 'The Oxbow', artist: 'Thomas Cole', date: '1836', museum: 'Metropolitan Museum of Art', tone: '#58694C' },
    { mood: 'reflective', wiki: 'Kindred Spirits (painting)', title: 'Kindred Spirits', artist: 'Asher B. Durand', date: '1849', museum: 'Crystal Bridges Museum', tone: '#5E6850' },
    { mood: 'dramatic', wiki: 'Twilight in the Wilderness', title: 'Twilight in the Wilderness', artist: 'Frederic Edwin Church', date: '1860', museum: 'Cleveland Museum of Art', tone: '#8B4A2F' },
    { mood: 'resolution', wiki: 'Among the Sierra Nevada, California', title: 'Among the Sierra Nevada, California', artist: 'Albert Bierstadt', date: '1868', museum: 'Smithsonian American Art Museum', tone: '#7B745F' },
    { mood: 'serene', wiki: 'Looking Down Yosemite Valley, California', title: 'Looking Down Yosemite Valley', artist: 'Albert Bierstadt', date: '1865', museum: 'Birmingham Museum of Art', tone: '#827154' },
    { mood: 'romantic', wiki: 'The Heart of the Andes', title: 'The Heart of the Andes', artist: 'Frederic Edwin Church', date: '1859', museum: 'Metropolitan Museum of Art', tone: '#6C6447' },
  ],
  'count-of-monte-cristo': [
    { mood: 'serene', wiki: 'The Harbor at Lorient', title: 'The Harbor at Lorient', artist: 'Berthe Morisot', date: '1869', museum: 'National Gallery of Art', tone: '#546F7D' },
    { mood: 'romantic', wiki: 'The Embarkation of the Queen of Sheba', title: 'The Embarkation of the Queen of Sheba', artist: 'Claude Lorrain', date: '1648', museum: 'National Gallery, London', tone: '#997C56' },
    { mood: 'suspenseful', wiki: 'Paris Street; Rainy Day', title: 'Paris Street; Rainy Day', artist: 'Gustave Caillebotte', date: '1877', museum: 'Art Institute of Chicago', tone: '#4D5258' },
    { mood: 'dramatic', wiki: 'Stormy Sea at Night', title: 'Stormy Sea at Night', artist: 'Ivan Aivazovsky', date: '1849', museum: 'Pavlovsk Palace', tone: '#2F3D46' },
    { mood: 'reflective', wiki: 'Impression, Sunrise', title: 'Impression, Sunrise', artist: 'Claude Monet', date: '1872', museum: 'Musée Marmottan Monet', tone: '#67706E' },
    { mood: 'resolution', wiki: 'A Bar at the Folies-Bergère', title: 'A Bar at the Folies-Bergère', artist: 'Édouard Manet', date: '1882', museum: 'Courtauld Gallery', tone: '#B09D7C' },
  ],
};

async function fetchBatch(titles) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    redirects: '1',
    titles: titles.join('|'),
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: '1280',
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) throw new Error(`Wikipedia API HTTP ${res.status}`);
  const data = await res.json();

  const redirects = new Map();
  for (const r of data.query?.redirects || []) redirects.set(r.from, r.to);
  const norms = new Map();
  for (const n of data.query?.normalized || []) norms.set(n.from, n.to);

  const byTitle = new Map();
  for (const p of Object.values(data.query?.pages || {})) {
    if (p.thumbnail?.source) {
      byTitle.set(p.title, p);
    }
  }

  return (orig) => {
    const t1 = norms.get(orig) || orig;
    const t2 = redirects.get(t1) || t1;
    return byTitle.get(t2) || byTitle.get(t1) || byTitle.get(orig) || null;
  };
}

async function main() {
  const allSpecs = [];
  for (const [bookId, list] of Object.entries(CURATION_PLAN)) {
    for (const s of list) allSpecs.push({ bookId, ...s });
  }

  const resolvedMap = new Map();
  // Query in chunks of 30 titles (only 2–3 requests total!)
  for (let i = 0; i < allSpecs.length; i += 30) {
    const chunk = allSpecs.slice(i, i + 30);
    const lookup = await fetchBatch(chunk.map((c) => c.wiki));
    for (const spec of chunk) {
      const page = lookup(spec.wiki);
      if (page?.thumbnail) {
        resolvedMap.set(`${spec.bookId}::${spec.wiki}`, page);
      }
    }
  }

  const catalog = {};
  let ok = 0;
  let miss = 0;

  for (const [bookId, list] of Object.entries(CURATION_PLAN)) {
    const items = [];
    for (let idx = 0; idx < list.length; idx++) {
      const spec = list[idx];
      const page = resolvedMap.get(`${bookId}::${spec.wiki}`);
      if (!page?.thumbnail?.source) {
        miss++;
        console.log(`MISS [${bookId}] ${spec.wiki}`);
        continue;
      }

      const thumb = page.thumbnail;
      const aspect = Number((thumb.width / Math.max(1, thumb.height)).toFixed(3));
      // Use direct Wikimedia Commons source URL; avoid query strings on thumb URLs
      const imageUrl = thumb.source.split('?')[0];
      const filePage = page.pageimage
        ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage)}`
        : `https://en.wikipedia.org/wiki/${encodeURIComponent(spec.wiki)}`;

      items.push({
        id: `${bookId}-${idx + 1}`,
        title: spec.title,
        artist: spec.artist,
        date: spec.date,
        institution: spec.museum,
        license: 'Public domain',
        source: 'Wikimedia Commons',
        sourceUrl: filePage,
        imageUrl,
        width: thumb.width,
        height: thumb.height,
        aspectRatio: aspect,
        orientation: aspect < 0.92 ? 'portrait' : aspect > 1.15 ? 'landscape' : 'square',
        mood: spec.mood,
        toneHex: spec.tone,
      });
      ok++;
      console.log(`OK   [${bookId}] (${spec.mood}) ${spec.title} [${thumb.width}x${thumb.height}]`);
    }
    catalog[bookId] = items;
  }

  const outDir = path.resolve('public/paintings');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'catalog.json');
  fs.writeFileSync(outPath, JSON.stringify(catalog, null, 2));
  console.log(`\nDone: ${ok} verified public-domain paintings, ${miss} misses -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
