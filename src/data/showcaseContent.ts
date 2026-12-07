export interface ShowcasePost {
  id: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  authorLocation: string;
  mediaType: 'photo' | 'video';
  mediaUrl: string;
  caption: string;
  category: 'Moment' | 'Reel' | 'Update';
  likesCount: number;
  commentsCount: number;
  timeLabel: string;
  audioLabel?: string;
}

export const SHOWCASE_POSTS: ShowcasePost[] = [
  {
    id: 'showcase_market_1',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: '/src/assets/images/avatar_creator_one_1796325248010.jpg',
    authorLocation: 'Lagos · Victoria Island',
    mediaType: 'photo',
    mediaUrl: '/src/assets/images/feed_street_market_1796325246859.jpg',
    caption:
      'Friday night market run with the crew — split the whole table instantly on JN Wallet in two taps. Zero cash, zero hassle.',
    category: 'Moment',
    likesCount: 284,
    commentsCount: 19,
    timeLabel: '2h',
  },
  {
    id: 'showcase_studio_2',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: '/src/assets/images/avatar_creator_one_1796325248010.jpg',
    authorLocation: 'Lagos · Victoria Island',
    mediaType: 'photo',
    mediaUrl: '/src/assets/images/feed_studio_workspace_1796325245461.jpg',
    caption:
      'Morning design sprint setup before client invoices settle. Clean desk, pour-over coffee, and quiet focus.',
    category: 'Update',
    likesCount: 142,
    commentsCount: 8,
    timeLabel: '5h',
  },
];

export const SHOWCASE_REELS: ShowcasePost[] = [
  {
    id: 'showcase_reel_skate',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: '/src/assets/images/avatar_creator_one_1796325248010.jpg',
    authorLocation: 'Coastline Promenade',
    mediaType: 'video',
    mediaUrl: '/src/assets/images/reel_city_skate_1796325246570.jpg',
    caption: 'Golden hour longboard session along the oceanfront boardwalk. Weekend energy unlocked.',
    category: 'Reel',
    likesCount: 1420,
    commentsCount: 64,
    timeLabel: '1h',
    audioLabel: 'Original Sound · Sunset Coastline',
  },
  {
    id: 'showcase_reel_coffee',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: '/src/assets/images/avatar_creator_one_1796325248010.jpg',
    authorLocation: 'Travertine Roastery',
    mediaType: 'video',
    mediaUrl: '/src/assets/images/reel_culinary_pour_1796325247749.jpg',
    caption: 'Double shot espresso over chilled oat milk — paid via QR at the bar in 3 seconds.',
    category: 'Reel',
    likesCount: 892,
    commentsCount: 31,
    timeLabel: '4h',
    audioLabel: 'Original Sound · Morning Brew',
  },
];
