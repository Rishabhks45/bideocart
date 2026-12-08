namespace Bideocart.Web;

public sealed record CastProfile(
    string Id, string Name, string Prompt, string Skin, string Hair, string Outfit,
    string HairStyle, bool Beard, bool BuiltIn);

public sealed record SceneActor(string Id, string Name, CastProfile Profile);
