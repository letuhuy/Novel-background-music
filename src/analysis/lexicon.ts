/**
 * Compact, zero-dependency literary lexicon for client-side and preprocessing NLP.
 * Covers classical 19th-century English prose vocabulary across valence, intensity,
 * narrative tension, sensory/descriptive imagery, and setting shifts.
 */

export const POSITIVE_WORDS = new Set([
  'admire', 'affection', 'agreeable', 'amiable', 'amusement', 'angel', 'beauty', 'beautiful',
  'beloved', 'blessed', 'blessing', 'bliss', 'bright', 'calm', 'cheer', 'cheerful', 'comfort',
  'comfortable', 'compassion', 'content', 'cordial', 'courage', 'dear', 'dearest', 'delight',
  'delighted', 'delightful', 'devotion', 'ease', 'enchanted', 'enjoy', 'enjoyment', 'esteem',
  'excellent', 'faith', 'faithful', 'favor', 'favour', 'fond', 'freedom', 'friend', 'friendly',
  'friendship', 'gay', 'generous', 'gentle', 'glad', 'glory', 'good', 'grace', 'graceful',
  'grateful', 'gratitude', 'great', 'happiness', 'happy', 'harmony', 'health', 'heart', 'heaven',
  'honest', 'honor', 'honour', 'hope', 'hopeful', 'kind', 'kindness', 'kiss', 'laugh', 'laughed',
  'laughter', 'liberty', 'light', 'love', 'loved', 'lovely', 'mercy', 'merry', 'mild', 'music',
  'noble', 'peace', 'peaceful', 'pleasant', 'pleasure', 'praise', 'precious', 'pride', 'pure',
  'quiet', 'radiant', 'relief', 'respect', 'rejoice', 'rich', 'serene', 'smile', 'smiled',
  'smiles', 'smiling', 'soft', 'solace', 'spirit', 'splendid', 'spring', 'sun', 'sunny',
  'sunshine', 'sweet', 'tenderness', 'tender', 'thank', 'thanks', 'triumph', 'true', 'trust',
  'truth', 'virtue', 'warm', 'warmth', 'welcome', 'well', 'wisdom', 'wise', 'wonderful', 'worth',
]);

export const NEGATIVE_WORDS = new Set([
  'abandon', 'abhor', 'agony', 'alarm', 'alone', 'anger', 'angry', 'anguish', 'anxious', 'anxiety',
  'ashamed', 'awful', 'bad', 'betray', 'bitter', 'black', 'blame', 'bleak', 'blind', 'blood',
  'bloody', 'broken', 'cold', 'condemn', 'cruel', 'cry', 'crying', 'curse', 'dark', 'darkness',
  'dead', 'death', 'deceive', 'despair', 'desperate', 'despise', 'destroy', 'devil', 'die', 'died',
  'dismal', 'distress', 'doubt', 'dread', 'dreadful', 'dull', 'evil', 'fail', 'fall', 'false',
  'fatal', 'fear', 'feared', 'fierce', 'fright', 'frightened', 'fury', 'furious', 'gloom', 'gloomy',
  'grave', 'grief', 'grim', 'groan', 'guilt', 'guilty', 'harsh', 'hate', 'hatred', 'heavy', 'hell',
  'hopeless', 'horrible', 'horror', 'hurt', 'ill', 'injury', 'jealous', 'kill', 'killed', 'lament',
  'lonely', 'lost', 'mad', 'madness', 'malice', 'melancholy', 'miserable', 'misery', 'mourn',
  'murder', 'mysterious', 'pain', 'painful', 'pale', 'panic', 'passion', 'pity', 'poison', 'poor',
  'prison', 'rage', 'regret', 'remorse', 'ruin', 'sad', 'savage', 'scorn', 'shadow', 'shame',
  'sharp', 'shock', 'sick', 'sin', 'sorrow', 'sorrowful', 'stern', 'storm', 'strange', 'suffer',
  'suffering', 'suspicion', 'tears', 'terrible', 'terror', 'threat', 'torment', 'tragedy', 'tremble',
  'trouble', 'ugly', 'unhappy', 'vengeance', 'vile', 'violent', 'weep', 'wicked', 'wild', 'woe',
  'wretched', 'wrong',
]);

export const TENSION_WORDS = new Set([
  'abrupt', 'alarm', 'anger', 'arrest', 'attack', 'battle', 'blood', 'breath', 'burst', 'cannon',
  'caught', 'chase', 'clash', 'close', 'command', 'conflict', 'confront', 'confess', 'crime',
  'cried', 'crisis', 'dagger', 'danger', 'dangerous', 'darted', 'demand', 'desperate', 'destroy',
  'doubt', 'dread', 'drawn', 'edge', 'enemy', 'escape', 'explode', 'fate', 'fear', 'fever', 'fight',
  'fire', 'flash', 'flee', 'force', 'frenzy', 'furious', 'gasp', 'glare', 'grasp', 'grave', 'grip',
  'gun', 'haste', 'heart', 'hidden', 'horror', 'hurry', 'instant', 'intense', 'judge', 'jump',
  'knife', 'leap', 'locked', 'loud', 'madly', 'march', 'menace', 'murder', 'mystery', 'nervous',
  'noise', 'panic', 'peril', 'pistol', 'plunge', 'police', 'prison', 'prisoner', 'quick', 'quickly',
  'rage', 'rapid', 'revenge', 'roar', 'rush', 'rushed', 'scream', 'secret', 'seize', 'seized',
  'shake', 'shook', 'shout', 'shouted', 'shriek', 'shut', 'silent', 'silence', 'slammed', 'soldier',
  'startled', 'step', 'stop', 'storm', 'struck', 'struggle', 'sudden', 'suddenly', 'suspense',
  'sword', 'tense', 'terror', 'threat', 'thunder', 'tight', 'trap', 'trembled', 'trembling', 'trial',
  'urgent', 'violent', 'wait', 'waiting', 'war', 'warning', 'watch', 'weapon', 'whisper', 'wound',
]);

export const INTENSITY_WORDS = new Set([
  'all', 'always', 'beyond', 'burning', 'deeply', 'desperately', 'enormous', 'entirely', 'eternal',
  'ever', 'every', 'exceedingly', 'extremely', 'fiercely', 'forever', 'greatly', 'heavily',
  'immense', 'infinite', 'intense', 'intensely', 'mighty', 'most', 'never', 'nothing', 'overwhelming',
  'passionately', 'profound', 'profoundly', 'quite', 'rather', 'scarcely', 'terribly', 'thoroughly',
  'too', 'tremendous', 'utter', 'utterly', 'vast', 'vehemently', 'very', 'violently', 'wholly',
]);

export const DESCRIPTIVE_WORDS = new Set([
  'amber', 'arch', 'azure', 'bank', 'beneath', 'blue', 'breeze', 'bright', 'brown', 'candle',
  'ceiling', 'chimney', 'cloud', 'clouds', 'cold', 'color', 'colour', 'copper', 'corridor',
  'crimson', 'curtain', 'dark', 'dawn', 'dim', 'distant', 'dust', 'dusk', 'earth', 'evening',
  'field', 'fire', 'flame', 'flower', 'flowers', 'fog', 'forest', 'frost', 'garden', 'gate',
  'glass', 'glow', 'gold', 'golden', 'grass', 'gray', 'grey', 'green', 'hall', 'hearth', 'hill',
  'horizon', 'ivy', 'lake', 'lamp', 'lantern', 'leaf', 'leaves', 'light', 'marble', 'meadow',
  'mist', 'moon', 'moonlight', 'morning', 'moss', 'mountain', 'night', 'oak', 'ocean', 'pale',
  'path', 'pine', 'pond', 'rain', 'river', 'road', 'roof', 'room', 'rose', 'sand', 'sea', 'shade',
  'shadow', 'shore', 'silk', 'silver', 'sky', 'smoke', 'snow', 'soft', 'stair', 'stars', 'stone',
  'street', 'sun', 'sunlight', 'sunset', 'table', 'timber', 'tower', 'tree', 'trees', 'twilight',
  'valley', 'velvet', 'wall', 'water', 'wave', 'waves', 'white', 'wind', 'window', 'winter', 'wood',
  'woods', 'yellow',
]);

export const SETTING_WORDS = new Set([
  'abbey', 'apartment', 'ballroom', 'bay', 'beach', 'bedroom', 'bridge', 'cabin', 'canal',
  'carriage', 'castle', 'cathedral', 'cell', 'chamber', 'chapel', 'church', 'city', 'cliff',
  'coach', 'coast', 'convent', 'cottage', 'country', 'court', 'courtyard', 'deck', 'drawing',
  'estate', 'field', 'forest', 'fort', 'gallery', 'garden', 'harbor', 'harbour', 'heath', 'hill',
  'house', 'inn', 'island', 'kitchen', 'lake', 'lane', 'library', 'london', 'manor', 'market',
  'meadow', 'monastery', 'moor', 'moscow', 'mountain', 'ocean', 'office', 'palace', 'paris',
  'park', 'parlor', 'parlour', 'path', 'petersburg', 'plain', 'pond', 'port', 'prison', 'quay',
  'river', 'road', 'rome', 'room', 'salon', 'school', 'sea', 'ship', 'shore', 'snow', 'square',
  'staircase', 'street', 'study', 'tavern', 'town', 'valley', 'village', 'voyage', 'woods',
]);

export const THEME_BUCKETS: Record<string, string[]> = {
  Nature: ['sea', 'ocean', 'water', 'wind', 'tree', 'forest', 'sky', 'sun', 'snow', 'rain', 'river', 'pond', 'woods', 'nature', 'earth', 'hill', 'mountain', 'night', 'morning'],
  Solitude: ['alone', 'silence', 'silent', 'quiet', 'solitude', 'still', 'lonely', 'calm', 'peace', 'retreat', 'dream', 'sleep', 'shadow'],
  Society: ['society', 'lady', 'gentleman', 'party', 'ball', 'letter', 'visit', 'family', 'marriage', 'fortune', 'house', 'estate', 'manners', 'pride', 'friend'],
  Conscience: ['soul', 'god', 'truth', 'sin', 'guilt', 'conscience', 'faith', 'prayer', 'heaven', 'spirit', 'virtue', 'mercy', 'judge', 'law', 'duty'],
  Conflict: ['war', 'battle', 'army', 'soldier', 'fire', 'blood', 'enemy', 'french', 'sword', 'danger', 'storm', 'struggle', 'revenge', 'fate'],
  Affection: ['love', 'heart', 'dear', 'affection', 'tenderness', 'hope', 'smile', 'happy', 'joy', 'tear', 'tears', 'kiss', 'beloved'],
  Inquiry: ['thought', 'mind', 'reason', 'idea', 'life', 'world', 'time', 'memory', 'book', 'study', 'knowledge', 'sense', 'question', 'philosophy'],
  Destiny: ['fate', 'chance', 'fortune', 'prison', 'escape', 'gold', 'secret', 'voyage', 'whale', 'ship', 'captain', 'horizon', 'years'],
};

export const STOPWORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with',
  'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her',
  'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up',
  'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time',
  'no', 'just', 'him', 'know', 'take', 'into', 'your', 'good', 'some', 'could', 'them', 'see',
  'other', 'than', 'then', 'now', 'only', 'come', 'its', 'over', 'think', 'also', 'back', 'after',
  'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because',
  'any', 'these', 'give', 'most', 'us', 'is', 'was', 'are', 'were', 'been', 'being', 'had', 'has',
  'did', 'does', 'done', 'said', 'mr', 'mrs', 'miss', 'sir', 'madam', 'chapter', 'part', 'book',
  'volume', 'very', 'much', 'more', 'such', 'upon', 'before', 'must', 'should', 'shall', 'may',
  'might', 'little', 'great', 'own', 'still', 'where', 'while', 'never', 'always', 'down', 'here',
  'those', 'through', 'against', 'again', 'man', 'men', 'woman', 'made', 'came', 'went', 'though',
  'yet', 'too', 'same', 'every', 'without', 'another', 'himself', 'herself', 'myself', 'yourself',
  'nothing', 'something', 'everything', 'anything', 'thought', 'heard', 'looked', 'seemed', 'told',
  'asked', 'replied', 'answered', 'cried', 'went', 'came', 'saw', 'knew', 'found', 'left', 'day',
  'days', 'night', 'long', 'last', 'old', 'young', 'face', 'hand', 'hands', 'eyes', 'head', 'mind',
  'voice', 'room', 'door', 'house', 'home', 'life', 'world', 'away', 'round', 'once', 'ever', 'soon',
]);

export const SUBORDINATING_MARKERS = new Set([
  'although', 'because', 'before', 'whereas', 'whenever', 'wherever', 'whether', 'while',
  'unless', 'until', 'though', 'since', 'however', 'nevertheless', 'moreover', 'therefore',
  'meanwhile', 'notwithstanding', 'consequently', 'furthermore', 'whose', 'whom', 'which',
]);
